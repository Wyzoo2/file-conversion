"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { ensureEngines, REQUIRED_FILES } = require("../src/core/engine-archive.js");

function makeRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fmf-engines-"));
}

function plantEngines(root) {
  for (const file of REQUIRED_FILES) {
    const full = path.join(root, "engines", file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, "stub");
  }
}

test("engines/ 齐全时不做任何事", () => {
  const root = makeRoot();
  try {
    plantEngines(root);
    const result = ensureEngines({ projectRoot: root });
    assert.equal(result.state, "present");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("既没有 engines/ 也没有归档时如实报告", () => {
  const root = makeRoot();
  try {
    const result = ensureEngines({ projectRoot: root });
    assert.equal(result.state, "no-archive");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("归档损坏时回滚目录并报告失败", () => {
  const root = makeRoot();
  try {
    fs.writeFileSync(path.join(root, "engines.zip"), "this is not a zip");
    const result = ensureEngines({ projectRoot: root });
    assert.equal(result.state, "failed");
    assert.equal(fs.existsSync(path.join(root, "engines")), false, "失败后不应留下半成品目录");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("关键文件清单覆盖全部九类引擎", () => {
  assert.equal(REQUIRED_FILES.length, 9);
  for (const file of REQUIRED_FILES) {
    assert.match(file, /\.(exe|com|gz)$/);
  }
});
