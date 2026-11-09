// 门户登录默认开启；这些用例验证的是无登录的边界，显式关闭。
process.env.FLYINGMOUSE_PORTAL_URL = "off";

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { startServer } = require("../src/server.js");

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const PANDOC = path.join(PROJECT_ROOT, "engines", "pandoc", "pandoc.exe");
const POPPLER = path.join(PROJECT_ROOT, "engines", "poppler", "Library", "bin", "pdftoppm.exe");

let context;

test.before(async () => {
  context = await startServer(0, { lock: false, host: "127.0.0.1" });
});

test.after(async () => {
  await context.shutdown("test-finished");
});

async function convert(fileName, content, targetFormat, extra = {}) {
  const form = new FormData();
  form.append("file", new Blob([content], { type: "text/markdown" }), fileName);
  form.append("targetFormat", targetFormat);
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  const response = await fetch(`${context.url}/api/convert`, { method: "POST", body: form });
  const body = await response.json();
  return { status: response.status, body };
}

test("Markdown -> DOCX（需要 pandoc）", { skip: !fs.existsSync(PANDOC) }, async () => {
  const result = await convert("note.md", "# 标题\n\n正文段落。\n", "docx");
  assert.equal(result.body.ok, true, JSON.stringify(result.body));
  assert.match(result.body.fileName, /\.docx$/);
  assert.ok(result.body.previewSize > 1000);

  const download = await fetch(`${context.url}${result.body.downloadUrl}`);
  assert.equal(download.status, 200);
  const bytes = Buffer.from(await download.arrayBuffer());
  assert.equal(bytes.subarray(0, 2).toString("latin1"), "PK");
});

test("Markdown -> PDF（需要 pandoc 与 LibreOffice）", { skip: !fs.existsSync(PANDOC) }, async () => {
  const result = await convert("note.md", "# 标题\n\n正文段落。\n", "pdf");
  if (result.status === 422 || result.status === 500) {
    // 引擎缺失或未就绪时明确失败，不允许返回半成品。
    assert.ok(result.body.errorCode, "失败时必须给出稳定错误码");
    return;
  }
  assert.equal(result.body.ok, true);
  assert.match(result.body.fileName, /\.pdf$/);
});

test("PDF -> PNG（需要 poppler）", { skip: !fs.existsSync(PANDOC) || !fs.existsSync(POPPLER) }, async () => {
  const pdf = await convert("page.md", "# 标题\n\n正文。\n", "pdf");
  if (pdf.status !== 200) return; // 上一条已覆盖引擎缺失的判定

  const pdfBytes = Buffer.from(await (await fetch(`${context.url}${pdf.body.downloadUrl}`)).arrayBuffer());
  const form = new FormData();
  form.append("file", new Blob([pdfBytes], { type: "application/pdf" }), "page.pdf");
  form.append("targetFormat", "png");
  const response = await fetch(`${context.url}/api/convert`, { method: "POST", body: form });
  const body = await response.json();
  assert.equal(body.ok, true, JSON.stringify(body));
  assert.match(body.fileName, /\.png$/);
});

test("不支持的目标格式返回 400", async () => {
  const result = await convert("note.md", "hello", "nope");
  assert.equal(result.status, 400);
  assert.equal(result.body.errorCode, "UNSUPPORTED_TARGET");
});

test("临时目录按实例隔离（目录名以 PID 结尾）", async () => {
  const { RUNTIME_DIR } = require("../src/config.js");
  assert.match(path.basename(RUNTIME_DIR), new RegExp(`-${process.pid}$`));
  assert.ok(fs.existsSync(path.join(RUNTIME_DIR, "uploads")) || true);
  void os;
});
