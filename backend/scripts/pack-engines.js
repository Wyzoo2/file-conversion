#!/usr/bin/env node
"use strict";

// 把 engines/ 打包成项目根的 engines.zip，供发布时随包分发。
//
//   npm --prefix backend run pack:engines
//   npm --prefix backend run pack:engines -- --force
//   node backend/scripts/pack-engines.js --source <dir> --dest <zip>
//
// 归档内顶层保留 engines/，服务首次启动会直接解压到项目根。
// 作者：牢蜂（LaoFeng）。仅供个人免费使用，禁止商业售卖/转卖/套壳。

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const REQUIRED = [
  "ffmpeg/ffmpeg.exe",
  "poppler/Library/bin/pdftoppm.exe",
  "qpdf/extracted/qpdf-12.4.0-msvc64/bin/qpdf.exe",
  "libreoffice/LibreOfficePortable/App/libreoffice/program/soffice.com",
  "pandoc/pandoc.exe",
  "docengine/docengine.exe",
  "docstructure/docstructure-engine.exe",
  "tessdata/eng.traineddata.gz",
  "dcraw/dcraw.exe"
];

function parseArgs(argv) {
  const options = {
    source: path.join(PROJECT_ROOT, "engines"),
    dest: path.join(PROJECT_ROOT, "engines.zip"),
    force: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--source") options.source = path.resolve(argv[++i] || "");
    else if (arg === "--dest") options.dest = path.resolve(argv[++i] || "");
    else if (arg === "--force") options.force = true;
    else throw new Error(`未知参数: ${arg}`);
  }
  return options;
}

function directorySize(dir) {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) total += fs.statSync(full).size;
    }
  }
  return total;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(options.source)) throw new Error(`引擎目录不存在: ${options.source}`);

  const missing = REQUIRED.filter((file) => !fs.existsSync(path.join(options.source, file)));
  if (missing.length) throw new Error(`引擎不完整，缺少:\n  ${missing.join("\n  ")}`);

  if (fs.existsSync(options.dest) && !options.force) {
    throw new Error(`目标已存在: ${options.dest}（加 --force 覆盖）`);
  }
  fs.rmSync(options.dest, { force: true });

  console.log(`打包 ${options.source} -> ${options.dest}`);
  const startedAt = Date.now();
  // 以项目根为基准打包，保证归档内顶层就是 engines/。
  execFileSync("tar", ["-a", "-cf", options.dest, "-C", path.dirname(options.source), path.basename(options.source)], {
    stdio: "inherit"
  });

  const raw = directorySize(options.source);
  const zipped = fs.statSync(options.dest).size;
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`完成：${(raw / 1024 ** 2).toFixed(0)} MB -> ${(zipped / 1024 ** 2).toFixed(0)} MB（${((zipped / raw) * 100).toFixed(0)}%），用时 ${seconds} 秒`);
  console.log("该归档不入库，随发布物单独分发；服务首次启动会自动解压到 engines/。");
}

try {
  main();
} catch (error) {
  console.error(`打包失败: ${error.message}`);
  process.exitCode = 1;
}
