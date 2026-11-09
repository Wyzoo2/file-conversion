"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  resolveHost, lanMode, isLoopbackHost, resolveAuthToken,
  allowsInsecureRemote, localAccessUrls,
  acquireInstanceLock, releaseInstanceLock, readInstanceLock, processAlive
} = require("../src/core/instance.js");

test("默认监听回环地址", () => {
  const previous = process.env.FLYINGMOUSE_HOST;
  delete process.env.FLYINGMOUSE_HOST;
  try {
    assert.equal(resolveHost(), "127.0.0.1");
    assert.equal(isLoopbackHost("127.0.0.1"), true);
    assert.equal(isLoopbackHost("localhost"), true);
    assert.equal(isLoopbackHost("127.0.0.5"), true);
    assert.equal(isLoopbackHost("192.168.1.10"), false);
    assert.equal(isLoopbackHost("0.0.0.0"), false);
  } finally {
    if (previous !== undefined) process.env.FLYINGMOUSE_HOST = previous;
  }
});

test("可通过环境变量覆盖监听地址", () => {
  const previous = process.env.FLYINGMOUSE_HOST;
  process.env.FLYINGMOUSE_HOST = "0.0.0.0";
  try {
    assert.equal(resolveHost(), "0.0.0.0");
    assert.equal(isLoopbackHost(resolveHost()), false);
  } finally {
    if (previous === undefined) delete process.env.FLYINGMOUSE_HOST;
    else process.env.FLYINGMOUSE_HOST = previous;
  }
});

test("内网模式：一条变量切到 0.0.0.0 并允许无令牌", () => {
  const prevHost = process.env.FLYINGMOUSE_HOST;
  const prevLan = process.env.FLYINGMOUSE_LAN;
  const prevInsecure = process.env.FLYINGMOUSE_ALLOW_INSECURE_REMOTE;
  delete process.env.FLYINGMOUSE_HOST;
  delete process.env.FLYINGMOUSE_ALLOW_INSECURE_REMOTE;
  process.env.FLYINGMOUSE_LAN = "1";
  try {
    assert.equal(lanMode(), true);
    assert.equal(resolveHost(), "0.0.0.0");
    assert.equal(isLoopbackHost(resolveHost()), false);
    assert.equal(allowsInsecureRemote(), true);
    assert.ok(localAccessUrls(5177).every((url) => url.startsWith("http://")));
  } finally {
    if (prevLan === undefined) delete process.env.FLYINGMOUSE_LAN; else process.env.FLYINGMOUSE_LAN = prevLan;
    if (prevHost !== undefined) process.env.FLYINGMOUSE_HOST = prevHost;
    if (prevInsecure !== undefined) process.env.FLYINGMOUSE_ALLOW_INSECURE_REMOTE = prevInsecure;
  }
});

test("显式 HOST 覆盖内网模式", () => {
  const prevHost = process.env.FLYINGMOUSE_HOST;
  const prevLan = process.env.FLYINGMOUSE_LAN;
  process.env.FLYINGMOUSE_LAN = "1";
  process.env.FLYINGMOUSE_HOST = "10.0.0.5";
  try {
    assert.equal(resolveHost(), "10.0.0.5");
  } finally {
    if (prevHost === undefined) delete process.env.FLYINGMOUSE_HOST; else process.env.FLYINGMOUSE_HOST = prevHost;
    if (prevLan === undefined) delete process.env.FLYINGMOUSE_LAN; else process.env.FLYINGMOUSE_LAN = prevLan;
  }
});

test("未设置令牌时返回空串", () => {
  const previous = process.env.FLYINGMOUSE_AUTH_TOKEN;
  delete process.env.FLYINGMOUSE_AUTH_TOKEN;
  try {
    assert.equal(resolveAuthToken(), "");
  } finally {
    if (previous !== undefined) process.env.FLYINGMOUSE_AUTH_TOKEN = previous;
  }
});

test("单实例锁：获取、读回、释放", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmf-lock-"));
  const lockPath = path.join(dir, "test.lock");
  try {
    const first = acquireInstanceLock({ lockPath, port: 1234 });
    assert.equal(first.acquired, true);
    const record = readInstanceLock({ lockPath });
    assert.equal(record.pid, process.pid);
    assert.equal(record.port, 1234);

    const released = releaseInstanceLock({ lockPath });
    assert.equal(released, true);
    assert.equal(fs.existsSync(lockPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("单实例锁：占用中的进程会阻止第二个实例", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmf-lock2-"));
  const lockPath = path.join(dir, "test.lock");
  // 用父进程 PID 冒充「另一个仍在运行的实例」。
  fs.writeFileSync(lockPath, JSON.stringify({ pid: process.ppid, port: 5177 }));
  try {
    const second = acquireInstanceLock({ lockPath });
    assert.equal(second.acquired, false);
    assert.equal(second.holder.pid, process.ppid);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("单实例锁：已退出进程留下的锁可被接管", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmf-lock3-"));
  const lockPath = path.join(dir, "test.lock");
  const deadPid = 999999;
  assert.equal(processAlive(deadPid), false);
  fs.writeFileSync(lockPath, JSON.stringify({ pid: deadPid, port: 5177 }));
  try {
    const takeover = acquireInstanceLock({ lockPath });
    assert.equal(takeover.acquired, true);
    assert.equal(takeover.stale, true);
    assert.equal(readInstanceLock({ lockPath }).pid, process.pid);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
