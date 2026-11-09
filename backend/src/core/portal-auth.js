"use strict";

// 门户登录认证：把云平台统一门户（cloud-portal）的账号体系接进来。
//
// 设计：
//   - 浏览器只跟本服务打交道，登录请求由本服务转发给门户（避免跨域与 CORS 依赖）
//   - 拿到门户签发的 access token 后，后续请求用 Bearer 回传
//   - 本服务用门户的 /.well-known/jwks.json 在本地验签（RS256），不逐次回源
//
// 环境变量：
//   FLYINGMOUSE_PORTAL_URL   覆盖默认门户地址；设为空字符串可关闭门户认证

const crypto = require("node:crypto");

const REQUEST_TIMEOUT_MS = 8000;
const JWKS_TTL_MS = 10 * 60 * 1000;
const CLOCK_SKEW_SECONDS = 60;

// 门户默认地址：无需任何配置即可登录；用 FLYINGMOUSE_PORTAL_URL 可覆盖。
const DEFAULT_PORTAL_URL = "http://192.168.9.222:3000";

function portalUrl() {
  const raw = process.env.FLYINGMOUSE_PORTAL_URL;
  if (raw === undefined) return DEFAULT_PORTAL_URL;
  const value = String(raw).trim();
  // 显式设为空 / off / none 时关闭门户认证（例如纯内网离线部署）。
  if (!value || /^(off|none|false|0)$/i.test(value)) return "";
  return value.replace(/\/+$/, "");
}

function portalEnabled() {
  return Boolean(portalUrl());
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let body = null;
    if (text) {
      try { body = JSON.parse(text); } catch { body = { message: text.slice(0, 500) }; }
    }
    return { status: response.status, body };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- JWKS 与验签 ---------------- */

let jwksCache = { keys: new Map(), fetchedAt: 0 };
let jwksLoading = null;

function decodeSegment(segment) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
}

async function loadJwks({ force = false } = {}) {
  const fresh = Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS;
  if (fresh && !force && jwksCache.keys.size) return jwksCache;
  if (jwksLoading) return jwksLoading;

  jwksLoading = (async () => {
    const { status, body } = await fetchJson(`${portalUrl()}/.well-known/jwks.json`);
    if (status !== 200 || !Array.isArray(body?.keys)) {
      throw new Error(`无法获取门户公钥（HTTP ${status}）`);
    }
    const keys = new Map();
    for (const jwk of body.keys) {
      if (!jwk?.kid || jwk.kty !== "RSA") continue;
      keys.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: "jwk" }));
    }
    if (!keys.size) throw new Error("门户公钥集合为空");
    jwksCache = { keys, fetchedAt: Date.now() };
    return jwksCache;
  })();

  try {
    return await jwksLoading;
  } finally {
    jwksLoading = null;
  }
}

/**
 * 校验门户 access token。
 * @returns {Promise<{ok: true, claims: object} | {ok: false, code: string, message: string}>}
 */
async function verifyAccessToken(token) {
  if (!portalEnabled()) return { ok: false, code: "PORTAL_DISABLED", message: "未启用户户登录。" };
  if (!token || typeof token !== "string") return { ok: false, code: "AUTH_TOKEN_REQUIRED", message: "缺少访问令牌。" };

  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, code: "AUTH_TOKEN_INVALID", message: "令牌格式不正确。" };

  let header;
  let claims;
  try {
    header = decodeSegment(parts[0]);
    claims = decodeSegment(parts[1]);
  } catch {
    return { ok: false, code: "AUTH_TOKEN_INVALID", message: "令牌无法解析。" };
  }
  if (header.alg !== "RS256") return { ok: false, code: "AUTH_TOKEN_INVALID", message: "不支持的签名算法。" };

  let keys = (await loadJwks()).keys;
  let publicKey = keys.get(header.kid);
  if (!publicKey) {
    // 门户可能轮换了密钥：强制刷新一次再找。
    keys = (await loadJwks({ force: true })).keys;
    publicKey = keys.get(header.kid);
  }
  if (!publicKey) return { ok: false, code: "AUTH_TOKEN_UNKNOWN_KEY", message: "令牌签名密钥未知。" };

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, "utf8");
  const signature = Buffer.from(parts[2].replace(/-/g, "+").replace(/_/g, "/"), "base64");
  const valid = crypto.verify("RSA-SHA256", signingInput, publicKey, signature);
  if (!valid) return { ok: false, code: "AUTH_TOKEN_INVALID", message: "令牌签名校验失败。" };

  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.exp === "number" && now > claims.exp + CLOCK_SKEW_SECONDS) {
    return { ok: false, code: "AUTH_TOKEN_EXPIRED", message: "登录已过期，请重新登录。" };
  }
  if (typeof claims.nbf === "number" && now + CLOCK_SKEW_SECONDS < claims.nbf) {
    return { ok: false, code: "AUTH_TOKEN_NOT_YET_VALID", message: "令牌尚未生效。" };
  }

  return { ok: true, claims };
}

/* ---------------- 门户接口代理 ---------------- */

async function login(username, password) {
  const result = await fetchJson(`${portalUrl()}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password })
  });
  if (portalDebug()) {
    // 只在排查时打开；密码永不落日志。
    console.log(`[portal] login ${username} -> HTTP ${result.status} ${JSON.stringify(result.body).slice(0, 400)}`);
  }
  return result;
}

function portalDebug() {
  return /^(1|true|yes)$/i.test(String(process.env.FLYINGMOUSE_PORTAL_DEBUG || ""));
}

async function logout(token) {
  return fetchJson(`${portalUrl()}/api/auth/logout`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` }
  });
}

function resetJwksCache() {
  jwksCache = { keys: new Map(), fetchedAt: 0 };
  jwksLoading = null;
}

module.exports = {
  portalUrl,
  portalEnabled,
  verifyAccessToken,
  login,
  logout,
  resetJwksCache
};
