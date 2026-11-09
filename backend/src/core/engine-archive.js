"use strict";

// 启动前自解压：把随包提供的 engines.zip 还原到本项目的 engines/ 目录。
// 不下载任何外部仓库；归档缺失或损坏时如实记录，服务仍可启动（转换能力降级）。

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const logger = require("./logger");

// backend/src/core -> 项目根
const PROJECT_ROOT = path.join(__dirname, "..", "..", "..");

// 解压后必须存在的关键文件（缺任何一项都说明归档不完整）
const REQUIRED_FILES = [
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

function isDirectoryWithContent(dir) {
  try {
    return fs.statSync(dir).isDirectory() && fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}

function missingFiles(root) {
  return REQUIRED_FILES.filter((file) => !fs.existsSync(path.join(root, file)));
}

/**
 * 若 engines/ 不存在则从 engines.zip 解压；已存在则完全不干预。
 * @param {{ force?: boolean, projectRoot?: string }} [options]
 * @returns {{ state: "present"|"extracted"|"no-archive"|"failed", detail?: string }}
 */
function ensureEngines({ force = false, projectRoot = PROJECT_ROOT } = {}) {
  const enginesDir = path.join(projectRoot, "engines");
  const archive = path.join(projectRoot, "engines.zip");
  const marker = path.join(projectRoot, "engines.archive.json");

  if (!force && isDirectoryWithContent(enginesDir)) {
    const missing = missingFiles(enginesDir);
    if (missing.length) {
      logger.warn(`engines/ 已存在但缺少 ${missing.length} 个关键文件；按现有内容继续，可用 --re-extract-engines 重新解压`);
    }
    return { state: "present" };
  }

  if (!fs.existsSync(archive)) {
    logger.warn(`未找到 ${archive}，转换引擎不可用；把引擎归档放到项目根目录后重启即可`);
    return { state: "no-archive", detail: archive };
  }

  const startedAt = Date.now();
  const sizeMb = (fs.statSync(archive).size / 1024 ** 2).toFixed(0);
  // logger.info 只进日志文件；首次启动时用户需要立刻看到反馈，这里同时写到 stdout。
  // 控制台用 ASCII，避免 Windows 非 UTF-8 代码页下中文乱码。
  const banner = `[engines] extracting ${path.basename(archive)} (${sizeMb} MB) -> engines/, please wait...`;
  console.log(banner);
  logger.info(`首次启动：正在解压转换引擎 ${path.basename(archive)}（${sizeMb} MB），约需 1-2 分钟`);

  // 直接解压到目标目录：Windows 上对大目录做 rename 常被实时扫描占用（EPERM），
  // 因此失败时整目录回滚，下次启动重新解压，而不是留下半成品。
  try {
    fs.rmSync(enginesDir, { recursive: true, force: true });
    execFileSync("tar", ["-xf", archive, "-C", projectRoot], { stdio: "inherit" });

    if (!isDirectoryWithContent(enginesDir)) {
      throw new Error("归档内没有 engines/ 目录");
    }
    const missing = missingFiles(enginesDir);
    if (missing.length) {
      throw new Error(`归档不完整，缺少: ${missing.join(", ")}`);
    }

    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`[engines] extracted in ${seconds}s, ${REQUIRED_FILES.length} key files verified`);
    logger.info(`引擎解压完成：${REQUIRED_FILES.length} 项检查通过，用时 ${seconds} 秒`);
    writeMarker(archive, marker);
    return { state: "extracted", detail: `${seconds}s` };
  } catch (error) {
    fs.rmSync(enginesDir, { recursive: true, force: true });
    console.error(`[engines] extraction failed: ${error.message}`);
    logger.error(`引擎解压失败：${error.message}；可手动解压 ${archive} 到项目根目录`, error);
    return { state: "failed", detail: error.message };
  }
}

function writeMarker(archive, marker) {
  try {
    const stat = fs.statSync(archive);
    fs.writeFileSync(marker, JSON.stringify({
      archive: path.basename(archive),
      bytes: stat.size,
      mtimeMs: stat.mtimeMs,
      extractedAt: new Date().toISOString(),
      files: REQUIRED_FILES.length
    }, null, 2), "utf8");
  } catch {
    // 记录失败不影响解压结果
  }
}

module.exports = { ensureEngines, REQUIRED_FILES };
