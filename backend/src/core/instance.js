"use strict";

// 实例级运行时策略：监听地址、访问令牌、单实例锁。
// 网页版默认只服务本机；改成对局域网/公网开放时必须同时设置访问令牌，否则拒绝启动。

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

function resolveHost() {
  const explicit = String(process.env.FLYINGMOUSE_HOST || "").trim();
  if (explicit) return explicit;
  // 内网模式：监听所有网卡，同事可用 http://<你的IP>:<端口> 直接打开页面。
  return lanMode() ? "0.0.0.0" : "127.0.0.1";
}

// 一条变量打开内网访问：监听 0.0.0.0 + 允许无令牌（局域网互信场景）。
function lanMode() {
  return /^(1|true|yes)$/i.test(String(process.env.FLYINGMOUSE_LAN || ""));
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
  return lanMode() || /^(1|true|yes)$/i.test(String(process.env.FLYINGMOUSE_ALLOW_INSECURE_REMOTE || ""));
}

// 启动时列出本机可被同事访问的地址。
function localAccessUrls(port) {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    for (const item of list || []) {
      if (item.family !== "IPv4" || item.internal) continue;
      addresses.push(`http://${item.address}:${port}`);
    }
  }
  return addresses;
}

// 是否由本进程直接托管前端静态文件。
// 前后端分离是默认形态：后端只提供 API，前端交给 Vite（开发）或静态服务器（生产）。
// 需要单进程托管时显式设置 FLYINGMOUSE_SERVE_FRONTEND=1。
function servesFrontend() {
  return /^(1|true|yes)$/i.test(String(process.env.FLYINGMOUSE_SERVE_FRONTEND || ""));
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
  lanMode,
  isLoopbackHost,
  resolveAuthToken,
  resolveCorsOrigins,
  allowsAnyCorsOrigin,
  allowsInsecureRemote,
  servesFrontend,
  localAccessUrls,
  defaultLockPath,
  processAlive,
  acquireInstanceLock,
  releaseInstanceLock,
  readInstanceLock
};
