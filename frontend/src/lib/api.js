import { t, language } from "../i18n/index.js";

const TOKEN_STORAGE_KEY = "flyingmouse.token.v1";
const API_BASE_STORAGE_KEY = "flyingmouse.apiBase.v1";
let authToken = "";
let apiBase = "";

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
 * 同时读取 ?token= 并移出地址栏。
 */
export function initClientConfig() {
  let token = "";
  let fromQuery = "";
  try {
    const url = new URL(window.location.href);
    token = url.searchParams.get("token") || "";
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
  authToken = token;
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

// crypto.randomUUID 只在安全上下文（HTTPS / localhost）可用；
// 内网通过 http://192.168.x.x 打开时它是 undefined，这里用 getRandomValues 兜底。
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
  // 极端兜底：仅用于本地进度关联，不参与任何安全判断。
  const stamp = Date.now().toString(16).padStart(12, "0");
  const tail = Math.random().toString(16).slice(2, 14).padEnd(12, "0");
  return `${stamp.slice(0, 8)}-${stamp.slice(8, 12)}-4${tail.slice(0, 3)}-a${tail.slice(3, 6)}-${tail.slice(6, 18).padEnd(12, "0")}`;
}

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
  const response = await fetch(apiUrl("/api/capabilities"), { cache: "no-store", headers: authHeaders() });
  if (!response.ok) throw new Error(t("capabilityFailed"));
  return response.json();
}

export async function fetchTargets(extension) {
  const response = await fetch(apiUrl("/api/targets"), {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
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
      const response = await fetch(apiUrl(`/api/conversion-progress/${id}`), { cache: "no-store", signal: controller.signal, headers: authHeaders() });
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
