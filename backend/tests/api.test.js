// 门户登录默认开启；这些用例验证的是无登录的边界，显式关闭。
process.env.FLYINGMOUSE_PORTAL_URL = "off";

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { startServer } = require("../src/server.js");

let context;

test.before(async () => {
  context = await startServer(0, { lock: false, host: "127.0.0.1" });
});

test.after(async () => {
  await context.shutdown("test-finished");
});

test("GET /api/capabilities 返回引擎与格式分组", async () => {
  const response = await fetch(`${context.url}/api/capabilities`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(typeof body.tools?.pdf, "boolean");
  assert.ok(body.groups?.pdf?.targets?.includes("txt"));
  assert.ok(Array.isArray(body.groups?.image?.inputs));
});

test("POST /api/targets 按扩展名给出目标", async () => {
  const response = await fetch(`${context.url}/api/targets`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ extension: "md" })
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.category, "text");
  assert.ok(body.targets.includes("txt"));
});

test("跨站 Origin 的写请求被拒绝", async () => {
  const response = await fetch(`${context.url}/api/targets`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://evil.example" },
    body: JSON.stringify({ extension: "md" })
  });
  assert.equal(response.status, 403);
});

test("前后端分离：白名单来源可跨域写，并返回 CORS 头", async () => {
  process.env.FLYINGMOUSE_CORS_ORIGINS = "http://front.example:8080";
  try {
    const preflight = await fetch(`${context.url}/api/targets`, {
      method: "OPTIONS",
      headers: {
        origin: "http://front.example:8080",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type"
      }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "http://front.example:8080");

    const allowed = await fetch(`${context.url}/api/targets`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://front.example:8080" },
      body: JSON.stringify({ extension: "md" })
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://front.example:8080");

    const rejected = await fetch(`${context.url}/api/targets`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://other.example" },
      body: JSON.stringify({ extension: "md" })
    });
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers.get("access-control-allow-origin"), null);
  } finally {
    delete process.env.FLYINGMOUSE_CORS_ORIGINS;
  }
});

test("通配符来源允许任意跨域", async () => {
  process.env.FLYINGMOUSE_CORS_ORIGINS = "*";
  try {
    const response = await fetch(`${context.url}/api/targets`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://any.example" },
      body: JSON.stringify({ extension: "md" })
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
  } finally {
    delete process.env.FLYINGMOUSE_CORS_ORIGINS;
  }
});

test("同源 Origin 的写请求被接受", async () => {
  const response = await fetch(`${context.url}/api/targets`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: context.url },
    body: JSON.stringify({ extension: "md" })
  });
  assert.equal(response.status, 200);
});

test("显式声明后可免令牌对外监听", async () => {
  delete process.env.FLYINGMOUSE_AUTH_TOKEN;
  process.env.FLYINGMOUSE_ALLOW_INSECURE_REMOTE = "1";
  let wide;
  try {
    wide = await startServer(0, { lock: false, host: "0.0.0.0" });
    assert.ok(wide.port > 0);
  } finally {
    delete process.env.FLYINGMOUSE_ALLOW_INSECURE_REMOTE;
    if (wide) await wide.shutdown("test-finished");
  }
});

test("配置令牌后：无令牌 401，请求头令牌通过，查询参数令牌通过", async () => {
  process.env.FLYINGMOUSE_AUTH_TOKEN = "test-token-value";
  try {
    const denied = await fetch(`${context.url}/api/capabilities`);
    assert.equal(denied.status, 401);

    const viaHeader = await fetch(`${context.url}/api/capabilities`, {
      headers: { authorization: "Bearer test-token-value" }
    });
    assert.equal(viaHeader.status, 200);

    const viaQuery = await fetch(`${context.url}/api/capabilities?token=test-token-value`);
    assert.equal(viaQuery.status, 200);

    const wrong = await fetch(`${context.url}/api/capabilities?token=nope`);
    assert.equal(wrong.status, 401);
  } finally {
    delete process.env.FLYINGMOUSE_AUTH_TOKEN;
  }
});

test("畸形 JSON 请求体返回 400 而不是 500", async () => {
  const response = await fetch(`${context.url}/api/targets`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json"
  });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.errorCode, "INVALID_JSON_BODY");
});

test("未知下载 id 返回 404", async () => {
  const response = await fetch(`${context.url}/downloads/00000000-0000-0000-0000-000000000000`);
  assert.equal(response.status, 404);
});

test("远程监听地址缺少令牌时拒绝启动", async () => {
  delete process.env.FLYINGMOUSE_AUTH_TOKEN;
  await assert.rejects(
    () => startServer(0, { lock: false, host: "0.0.0.0" }),
    (error) => error.code === "AUTH_TOKEN_REQUIRED_FOR_REMOTE"
  );
});
