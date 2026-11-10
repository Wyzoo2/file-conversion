import { language, t } from "../i18n/index.js";

const TOKEN_STORAGE_KEY = "flyingmouse.token.v1";
const API_BASE_STORAGE_KEY = "flyingmouse.apiBase.v1";

let authToken = "";
let apiBase = "";
let portalMode = false;
let bootstrapToken = false;
let unauthorizedHandler = null;

function readEnvApiBase() {
  try {
    return String(import.meta.env?.VITE_API_BASE || "").trim();
  } catch {
    return "";
  }
}

function normalizeBase(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text.replace(/\/+$/, "");
}

/**
 * 前后端分离部署时，通过以下任一方式指定后端地址（优先级从高到低）：
 *   1. 打开页面时带 ?api=http://192.168.1.10:5177
 *   2. 之前保存过的地址（localStorage）
 *   3. 构建期注入的 VITE_API_BASE
 *   4. 留空 = 同源（单进程部署，默认）
 * 同时读取 ?token=（共享令牌）并移出地址栏。
 */
export function initClientConfig() {
  let token = "";
  let fromQuery = "";
  let queryToken = "";
  try {
    const url = new URL(window.location.href);
    queryToken = url.searchParams.get("token") || "";
    token = queryToken;
    fromQuery = normalizeBase(url.searchParams.get("api") || "");
    if (token) url.searchParams.delete("token");
    if (fromQuery) url.searchParams.delete("api");
    if (token || fromQuery) {
      window.history.replaceState({}, "", `${url.pathname}${url.search ? url.search : ""}${url.hash}`);
    }
    if (!token) token = sessionStorage.getItem(TOKEN_STORAGE_KEY) || "";
    apiBase = fromQuery
      || normalizeBase(localStorage.getItem(API_BASE_STORAGE_KEY) || "")
      || normalizeBase(readEnvApiBase());
  } catch {
    // 地址解析或 storage 不可用时按同源、无令牌处理。
    apiBase = normalizeBase(readEnvApiBase());
  }
  // 不要用空值覆盖已经恢复的登录令牌（store 在模块加载时就恢复了门户 token）
  if (token) authToken = token;
  bootstrapToken = Boolean(queryToken);
  try {
    if (token) sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    if (fromQuery) localStorage.setItem(API_BASE_STORAGE_KEY, apiBase);
  } catch {
    // 持久化失败不影响本次会话。
  }
  return { apiBase, hasToken: Boolean(authToken) };
}

// 把后端相对路径拼成绝对地址；已是绝对地址时原样返回。
export function apiUrl(pathname) {
  if (!pathname) return pathname;
  if (/^https?:\/\//i.test(pathname)) return pathname;
  return `${apiBase}${pathname}`;
}

/* ---------------- 令牌 ---------------- */

export function getAuthToken() {
  return authToken;
}

/** 当前令牌是否来自 ?token=（共享令牌），而不是门户登录。 */
export function hasBootstrapToken() {
  return bootstrapToken;
}

export function setAuthToken(value) {
  authToken = String(value || "");
}

export function isPortalEnabled() {
  return portalMode;
}

/** 统一处理 401：清空令牌并通知上层回到登录页。 */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

// <img>/<iframe>/<a download> 无法附加请求头，令牌只能放进查询参数。
export function withToken(url) {
  if (!url) return url;
  const absolute = apiUrl(url);
  if (!authToken) return absolute;
  try {
    const parsed = new URL(absolute, window.location.origin);
    if (!parsed.searchParams.has("token")) parsed.searchParams.set("token", authToken);
    return parsed.href;
  } catch {
    return absolute;
  }
}

function authHeaders(extra = {}) {
  return authToken ? { ...extra, Authorization: `Bearer ${authToken}` } : extra;
}

/** 带鉴权的 fetch：命中 401 时清令牌并触发回调。 */
export async function authFetch(pathname, options = {}) {
  const response = await fetch(apiUrl(pathname), {
    ...options,
    headers: authHeaders(options.headers)
  });
  if (response.status === 401) {
    authToken = "";
    unauthorizedHandler?.();
  }
  return response;
}

/* ---------------- 门户登录 ---------------- */

/** 公开接口：判断后端是否启用了门户登录。 */
export async function fetchAuthConfig() {
  const response = await fetch(apiUrl("/api/auth/config"), { cache: "no-store", headers: authHeaders() });
  if (!response.ok) throw new Error(t("capabilityFailed"));
  const body = await response.json();
  portalMode = Boolean(body?.portal);
  return { portal: portalMode, portalUrl: body?.portalUrl || "", sharedToken: Boolean(body?.sharedToken) };
}

/** 登录：{ username, password } -> { access_token, expires_in, user } */
export async function loginRequest(username, password) {
  const response = await fetch(apiUrl("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password })
  });
  const body = await parseResponse(response);
  if (!response.ok) throw responseError(body, response.status);
  if (!body?.access_token) {
    const error = new Error(t("login.errorDefault"));
    error.errorCode = "LOGIN_FAILED";
    throw error;
  }
  return body;
}

export async function fetchMe() {
  const response = await authFetch("/api/auth/me", { cache: "no-store" });
  if (!response.ok) throw responseError(await parseResponse(response), response.status);
  return response.json();
}

/* ---------------- 我的文件（MinIO + MySQL） ---------------- */

/** 已保存文件列表；带 total / usedBytes / retainDays / items。 */
export async function fetchFiles({ page = 1, pageSize = 20, q = "" } = {}) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (q) params.set("q", q);
  const response = await authFetch(`/api/files?${params.toString()}`, { cache: "no-store" });
  if (!response.ok) throw responseError(await parseResponse(response), response.status);
  return response.json();
}

/** 删除一条已保存文件（后端硬删除，对象一并移除）。 */
export async function deleteFile(id) {
  const response = await authFetch(`/api/files/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw responseError(await parseResponse(response), response.status);
  return response.json();
}



export async function logoutRequest() {
  try {
    await authFetch("/api/auth/logout", { method: "POST" });
  } catch {
    // 登出失败不影响本地清理
  }
}

/* ---------------- 预览（必须带鉴权头，不能把令牌放进查询参数） ---------------- */

// /previews/:id 不接受查询参数（带 ? 会被后端判为未找到），因此用 fetch 带 Bearer 取回再转 blob。
export async function fetchPreviewBlob(pathname) {
  const response = await authFetch(pathname, { cache: "no-store" });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.blob();
}

export async function fetchPreviewText(pathname) {
  const response = await authFetch(pathname, { cache: "no-store" });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.text();
}

/* ---------------- 其余 API ---------------- */

export async function parseResponse(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

export function responseErrorMessage(result, status) {
  const localized = language.value === "en-US" ? result?.messages?.enUS : result?.messages?.zhCN;
  return localized || result?.error || t("serverReturned", { status });
}

export function responseError(result, status) {
  const errorCode = result?.errorCode ? String(result.errorCode) : "";
  const message = responseErrorMessage(result, status);
  const error = new Error(errorCode ? `${message} [${errorCode}]` : message);
  error.errorCode = errorCode;
  return error;
}

export function localizedWarnings(result) {
  return (Array.isArray(result?.warnings) ? result.warnings : []).map((warning) => {
    const localized = language.value === "en-US" ? warning?.messages?.enUS : warning?.messages?.zhCN;
    return localized || warning?.code || "";
  }).filter(Boolean);
}

export async function fetchCapabilities() {
  const response = await authFetch("/api/capabilities", { cache: "no-store" });
  if (!response.ok) throw new Error(t("capabilityFailed"));
  return response.json();
}

export async function fetchTargets(extension) {
  const response = await authFetch("/api/targets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ extension })
  });
  if (!response.ok) throw new Error(t("capabilityFailed"));
  return response.json();
}

/**
 * POST 请求由自己持有结果；轮询只描述当前阶段，绝不结束或改写请求。
 */
export async function postWithProgress(url, form, { onSnapshot, onStart } = {}) {
  const id = randomId();
  const controller = new AbortController();
  let closed = false;
  let timer = null;

  const poll = async () => {
    try {
      const response = await fetch(apiUrl(`/api/conversion-progress/${id}`), {
        cache: "no-store",
        signal: controller.signal,
        headers: authHeaders()
      });
      if (response.ok && !closed) {
        const snapshot = await response.json();
        if (!closed && snapshot?.id === id && onSnapshot) onSnapshot(snapshot);
      }
    } catch {
      // A missing progress response is not a failed conversion.
    } finally {
      if (!closed) timer = setTimeout(poll, 500);
    }
  };

  try {
    onStart?.();
    const requestPromise = fetch(apiUrl(url), {
      method: "POST",
      body: form,
      headers: authHeaders({ "X-FlyingMouse-Progress-Id": id })
    });
    void poll();
    const response = await requestPromise;
    if (response.status === 401) {
      authToken = "";
      unauthorizedHandler?.();
    }
    const result = await parseResponse(response);
    if (!response.ok) throw responseError(result, response.status);
    return result;
  } finally {
    closed = true;
    controller.abort();
    if (timer !== null) clearTimeout(timer);
  }
}

export function releaseResultIds(ids) {
  for (let index = 0; index < ids.length; index += 1000) {
    void fetch(apiUrl("/api/downloads/release"), {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ ids: ids.slice(index, index + 1000) })
    }).catch(() => {});
  }
}

// crypto.randomUUID 只在安全上下文可用；内网 http://192.168.x.x 下需要兜底。
function randomId() {
  const webCrypto = globalThis.crypto;
  if (typeof webCrypto?.randomUUID === "function") return webCrypto.randomUUID();
  if (typeof webCrypto?.getRandomValues === "function") {
    const bytes = webCrypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  const stamp = Date.now().toString(16).padStart(12, "0");
  const tail = Math.random().toString(16).slice(2, 14).padEnd(12, "0");
  return `${stamp.slice(0, 8)}-${stamp.slice(8, 12)}-4${tail.slice(0, 3)}-a${tail.slice(3, 6)}-${tail.slice(6, 18).padEnd(12, "0")}`;
}
