// 门户登录默认开启；这些用例验证的是无登录的边界，显式关闭。
process.env.FLYINGMOUSE_PORTAL_URL = "off";

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { startServer } = require("../src/server.js");
const { readInstanceLock } = require("../src/core/instance.js");
const { RUNTIME_DIR } = require("../src/config.js");

test("优雅退出：关闭服务、释放单实例锁、清理临时目录", async () => {
  // 用独立的锁路径，避免与其他测试进程或本机既有实例互相干扰。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmf-shutdown-"));
  const lockPath = path.join(dir, "test.lock");
  const context = await startServer(0, { host: "127.0.0.1", lockPath });

  try {
    assert.equal(readInstanceLock({ lockPath })?.pid, process.pid);
    assert.equal((await fetch(`${context.url}/api/capabilities`)).status, 200);

    await context.shutdown("test");

    await assert.rejects(() => fetch(`${context.url}/api/capabilities`), "关闭后端口不应再接受连接");
    assert.equal(fs.existsSync(lockPath), false, "退出后应删除单实例锁");
    const uploads = path.join(RUNTIME_DIR, "uploads");
    assert.ok(!fs.existsSync(uploads) || fs.readdirSync(uploads).length === 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
