"use strict";

// 实例级运行时策略：监听地址、访问令牌、单实例锁。
// 网页版默认只服务本机；改成对局域网/公网开放时必须同时设置访问令牌，否则拒绝启动。

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

function resolveHost() {
  return String(process.env.FLYINGMOUSE_HOST || "127.0.0.1").trim() || "127.0.0.1";
}

function isLoopbackHost(host) {
  const value = String(host || "").trim().toLowerCase();
  return LOOPBACK.has(value) || value.startsWith("127.");
}

// 每次请求都读取，便于测试与运行时调整；未设置时返回空串（不启用鉴权）。
function resolveAuthToken() {
  const value = String(process.env.FLYINGMOUSE_AUTH_TOKEN || "").trim();
  return value;
}

/**
 * 允许跨域访问的前端来源白名单。
 * - 空：不启用跨域，只接受同源请求（默认，兼容单进程部署）
 * - "*"：允许任意来源（仅建议在反向代理已做鉴权时使用）
 * - 逗号分隔的 origin 列表：精确匹配协议 + 主机 + 端口
 */
function resolveCorsOrigins() {
  return String(process.env.FLYINGMOUSE_CORS_ORIGINS || "")
    .split(",")
    .map((item) => item.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

function allowsAnyCorsOrigin(origins = resolveCorsOrigins()) {
  return origins.includes("*");
}

// 显式声明可以不带令牌对外提供服务（内网/已由反向代理鉴权时使用）。
function allowsInsecureRemote() {
  return /^(1|true|yes)$/i.test(String(process.env.FLYINGMOUSE_ALLOW_INSECURE_REMOTE || ""));
}

// 是否由本进程直接托管前端静态文件；纯 API 部署可设为 0。
function servesFrontend() {
  return !/^(0|false|no)$/i.test(String(process.env.FLYINGMOUSE_SERVE_FRONTEND || "1"));
}

function defaultLockPath() {
  return path.join(os.tmpdir(), "flyingmouse-format.instance.lock");
}

function processAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM 表示进程存在但无权限，仍算存活。
    return error.code !== "ESRCH";
  }
}

/**
 * 单实例锁：同一个 userData 只允许一个服务实例。
 * @returns {{ acquired: boolean, holder?: {pid:number, port?:number, startedAt?:string}, lockPath: string, stale?: boolean }}
 */
function acquireInstanceLock({ lockPath = defaultLockPath(), port = null } = {}) {
  const record = { pid: process.pid, port, startedAt: new Date().toISOString() };
  const read = () => {
    try {
      const parsed = JSON.parse(fs.readFileSync(lockPath, "utf8"));
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  };

  const existing = read();
  if (existing && existing.pid !== process.pid && processAlive(existing.pid)) {
    return { acquired: false, holder: existing, lockPath };
  }

  const stale = Boolean(existing);
  const temporary = `${lockPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(record, null, 2), { flag: "w", mode: 0o600 });
    fs.renameSync(temporary, lockPath);
  } catch (error) {
    try { fs.rmSync(temporary, { force: true }); } catch { /* 忽略清理失败 */ }
    return { acquired: false, holder: existing, lockPath, error: error.code || error.message };
  }
  return { acquired: true, lockPath, stale, record };
}

function releaseInstanceLock({ lockPath = defaultLockPath() } = {}) {
  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    // 只删除自己的锁，避免误删接管者的锁。
    if (parsed?.pid !== process.pid) return false;
    fs.rmSync(lockPath, { force: true });
    return true;
  } catch {
    return false;
  }
}

function readInstanceLock({ lockPath = defaultLockPath() } = {}) {
  try {
    return JSON.parse(fs.readFileSync(lockPath, "utf8"));
  } catch {
    return null;
  }
}

module.exports = {
  LOOPBACK,
  resolveHost,
  isLoopbackHost,
  resolveAuthToken,
  resolveCorsOrigins,
  allowsAnyCorsOrigin,
  allowsInsecureRemote,
  servesFrontend,
  defaultLockPath,
  processAlive,
  acquireInstanceLock,
  releaseInstanceLock,
  readInstanceLock
};
