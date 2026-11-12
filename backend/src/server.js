// 配置来源顺序：真实环境变量 > 项目根 .env。
// 必须在最前面：config.js、instance.js 等模块加载时就会读取这些变量。
// 只在作为入口直接运行时读取；被测试 require 时不加载，避免继承本机 .env 影响用例。
const { loadEnvFile } = require("./core/env.js");
const envFile = require.main === module ? loadEnvFile() : { loaded: false, keys: [], file: "" };

// 引擎归档必须在 config.js 解析路径之前就位：
// config 在模块加载时就会把找不到的引擎固化成裸命令名（ffmpeg / soffice），
// 之后再解压也不会重新探测。因此这一步必须紧跟在配置加载之后。
const { ensureEngines } = require("./core/engine-archive.js");
if (require.main === module) {
  ensureEngines({ force: process.argv.includes("--re-extract-engines") });
}

const crypto = require("crypto");
const { randomUUID } = crypto;
const fs = require("fs");
const fsp = require("fs/promises");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { fileURLToPath, pathToFileURL } = require("url");
const express = require("express");
const mime = require("mime-types");
const { createBudgetedUpload } = require("./core/upload-budget.js");
const {
  resolveHost, lanMode, isLoopbackHost, resolveAuthToken, resolveCorsOrigins, allowsAnyCorsOrigin,
  allowsInsecureRemote, servesFrontend, localAccessUrls,
  acquireInstanceLock, releaseInstanceLock, defaultLockPath
} = require("./core/instance.js");
const {
  portalEnabled, portalUrl, verifyAccessToken, login: portalLogin, logout: portalLogout
} = require("./core/portal-auth.js");
const minio = require("./storage/minio.js");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const execFileAsync = promisify(execFile);
const { saveConversionResult, savingEnabled } = require("./storage/save-result.js");
const database = require("./database/index.js");
const filesRepo = require("./database/files-repo.js");
const usersRepo = require("./database/users-repo.js");
const ownedTasks = require("./core/owned-tasks.js");
const { createProgressHttpLifecycle, reportConversionProgress } = require("./core/conversion-progress.js");
const { cancellationError, throwIfCanceled } = require("./core/conversion-cancellation.js");
const sanitize = require("sanitize-filename");
const sharp = require("sharp");
const ExcelJS = require("exceljs");
const yazl = require("yazl");
const yauzl = require("yauzl");
const { PDFDocument } = require("pdf-lib");
const { assertPdfInputHeader } = require("./pdf/pdf-input.js");

const { createTurndownService, htmlToMarkdown, markdownToHtml, csvToJsonObjects, jsonToCsv, csvToMarkdown, csvToHtmlTable } = require("./text/text-conversion.js");
const { convertRasterImage } = require("./image/image-conversion.js");
const { isBmpFileSync, decodeBmpToRaw } = require("./image/bmp-input.js");
const { xmlToJson } = require("./text/xml-json.js");
const { convertEbook, convertTextToEpub } = require("./text/ebook.js");
const { readTextInput } = require("./text/text-encoding.js");
const { pandocPath } = require("./text/markdown-document.js");
const yaml = require("js-yaml");
const {
  LIMITS,
  ResourceLimitError,
  assertImageMetadata,
  assertImagePdfBudget,
  assertBatchBytes,
  assertPdfPages
} = require("./core/resource-policy.js");
const { buildPdfTableWorkbook, detectTableLinesFromRaw } = require("./pdf/pdf-table-runtime.js");
const { convertOfdToPdf } = require("./ofd/ofd-convert.js");
const { OfficeEngineError, probeLibreOffice, runLibreOffice } = require("./office/office-engine.js");
const { getOfficeState, waitForOfficeReady, OfficePreparationError } = require("./office/office-readiness.js");
const { getStructuredPdfAvailability } = require("./pdf/pdf-structure-engine.js");
const { inspectXlsxForCsv } = require("./office/office-quality.js");
const logger = require("./core/logger.js");

// Prefer the Electron main process's debug.log (set via FLYINGMOUSE_LOG_FILE
// or setLogFile); standalone `node server.js` falls back to a temp file.
if (process.env.FLYINGMOUSE_LOG_FILE) {
  logger.setLogFile(process.env.FLYINGMOUSE_LOG_FILE);
}

const config = require("./config.js");
const {
  ensureDirs,
  run,
  commandExists,
  extFromName,
  decodeUploadFileName,
  normalizeExt,
  categoryForExt,
  targetsForExt,
  platformCapabilities,
  experimentalInputWarning,
  safeBaseName,
  outputExtFor,
  outputNameFor,
  outputPathFor,
  registerDownload,
  releaseDownloads,
  retainDownloadResponse,
  escapeHtml
} = require("./core/utils.js");
const { convertMedia, probeAudioTrack } = require("./media/media.js");
const { convertSubtitle } = require("./media/subtitles.js");
const { zipFiles, writeZipArchive, openZipEntries, readZipEntryToFile, listZipEntries } = require("./core/zip-util.js");
const {
  convertPdfDecrypt,
  assertPdfTableOcrQuality,
  convertPdf,
  splitPdfToZip,
  mergePdfFiles,
  renderPdfPages,
  emitPdfPageImages,
  convertScannedPdfToOcrText,
  convertScannedPdfToOcrDocx,
  convertScannedPdfToOcrHtml,
  ocrScannedPdfPages,
  convertPresentationToImages,
  convertPresentationToHtml,
  convertZipImagesToPdf
} = require("./pdf/pdf.js");
const { extractMarkdownPackage } = require("./text/markdown-package.js");
const {
  htmlToText,
  escapeXml,
  mdInlineRuns,
  docxRunXml,
  docxParagraphXml,
  splitHtmlIntoLines,
  convertTextToDocx,
  parseJsonText,
  convertText,
  convertCsvToXlsx,
  convertCsvToPdf,
  parseCsvRecords,
  readTabularText
} = require("./text/text-docx.js");
const {
  libreOfficeFilterFor,
  findConvertedFile,
  convertWithLibreOffice,
  convertDocumentToMarkdown,
  convertDocumentToText,
  externalizeMarkdownImages
} = require("./office/office-convert.js");
const {
  convertImage,
  prepareImageInput,
  isHeicFileSync,
  inspectImageMetadata,
  convertImageToVideo,
  pdfAscii,
  pdfNumber,
  readImageForPdf,
  readPngAsPdfImage,
  convertImagesToPdf
} = require("./image/image.js");
const {
  ocrAvailable,
  createOcrWorker,
  recognizeImageTextWithWorker,
  convertImageToOcrText
} = require("./image/ocr.js");
const {
  normalizePdfjsEntry,
  isMissingPdfjsEntry,
  resolvePdfjsEntrySpecifiers,
  loadPdfjsModule,
  createPdfjsLoader,
  loadPdfjs
} = require("./pdf/pdfjs.js");
const {
  groupPdfItemsIntoRows,
  extractPdfRowsByPage,
  sheetName,
  applyColumnWidths,
  renderPdfTablePage,
  preparePdfTableOcrImage,
  recognizePdfTablePage,
  extractComplexPdfTableModel,
  addPdfTableNotes,
  writePdfTableWorkbook
} = require("./pdf/pdf-table.js");
const {
  ROOT,
  DEFAULT_PORT,
  RUNTIME_DIR,
  UPLOAD_DIR,
  OUTPUT_DIR,
  MAX_UPLOAD_BYTES,
  FFMPEG_PATH,
  LIBREOFFICE_PATH,
  PDFTOPPM_PATH,
  TESSDATA_PATH,
  DCRAW_PATH,
  CR2_DECODER_PATH,
  imageInput,
  designInput,
  rawInput,
  imageFormatTargets,
  imageVideoTargets,
  imageOcrTargets,
  imageTargets,
  textInput,
  textTargets,
  documentInput,
  documentTargets,
  spreadsheetInput,
  spreadsheetTargets,
  presentationInput,
  presentationTargets,
  pdfInput,
  pdfTextTargets,
  pdfImageTargets,
  audioInput,
  videoInput,
  mediaAudioTargets,
  mediaVideoTargets,
  mediaTargets,
  experimentalInputsByCategory,
  experimentalInputSet,
  allTargets,
  downloads,
  PRODUCT_EXPIRY_MS
} = require("./config.js");

const app = express();
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'"
].join("; ");

let cachedTesseract = null;

const upload = createBudgetedUpload({ directory: UPLOAD_DIR, maxFileBytes: MAX_UPLOAD_BYTES });
const conversionProgress = createProgressHttpLifecycle();

// 只清理「孤儿」临时文件：不在 downloads 登记表里、且超过 PRODUCT_EXPIRY_MS 未修改
// 的（上传残留/崩溃残片）。已登记产物在程序运行期间永不过期（2026-09-07 决策：
// 「转换出来的文件放在里面不该过期」），全量清理由退出时 purge + 启动时对历史
// 实例目录的回收负责。dirs/registry 参数化供单测注入。
function registeredFilePaths(registry) {
  const paths = new Set();
  for (const item of registry.values()) {
    if (item.filePath) paths.add(path.resolve(item.filePath));
    if (item.assetsDir) paths.add(path.resolve(item.assetsDir));
  }
  return paths;
}

async function cleanupOldFiles({ dirs = [UPLOAD_DIR, OUTPUT_DIR], registry = downloads } = {}) {
  const cutoff = Date.now() - PRODUCT_EXPIRY_MS;
  const registered = registeredFilePaths(registry);
  for (const dir of dirs) {
    const files = await fsp.readdir(dir).catch(() => []);
    await Promise.all(files.map(async (file) => {
      const filePath = path.join(dir, file);
      if (registered.has(path.resolve(filePath))) return;
      const stat = await fsp.stat(filePath).catch(() => null);
      if (stat && stat.mtimeMs < cutoff) {
        await fsp.rm(filePath, { recursive: true, force: true }).catch(() => {});
      }
    }));
  }
}

// 退出前清空本实例的上传/产物目录（downloads 表随进程消失，产物再无保存机会）。
async function purgeRuntimeDirs({ dirs = [UPLOAD_DIR, OUTPUT_DIR] } = {}) {
  for (const dir of dirs) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    await fsp.mkdir(dir, { recursive: true }).catch(() => {});
  }
}

// Legacy explicit maintenance helper; desktop shutdown uses bounded async cleanup.
function purgeRuntimeDirsSync({ dirs = [UPLOAD_DIR, OUTPUT_DIR], fsModule = fs } = {}) {
  for (const dir of dirs) {
    try { fsModule.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
    try { fsModule.mkdirSync(dir, { recursive: true }); } catch { /* best effort */ }
  }
}

function runtimeProcessIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Lack of permission is not evidence that another instance has exited.
    return error.code !== "ESRCH";
  }
}

// Reclaim only old, exactly named PID directories whose process has exited.
// The parent directory timestamp does not track changes to nested output files.
async function purgeStaleRuntimeDirs({ runtimeDir = RUNTIME_DIR } = {}) {
  runtimeDir = path.resolve(runtimeDir);
  const parent = path.dirname(runtimeDir);
  const base = path.basename(runtimeDir);
  const currentInstance = /^(.*-)(\d+)$/.exec(base);
  if (!currentInstance) return;
  const prefix = currentInstance[1];
  const cutoff = Date.now() - PRODUCT_EXPIRY_MS;
  const entries = await fsp.readdir(parent, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries
    .filter((entry) => {
      if (!entry.isDirectory() || !entry.name.startsWith(prefix)
        || path.join(parent, entry.name) === runtimeDir) return false;
      const suffix = entry.name.slice(prefix.length);
      const pid = Number(suffix);
      return /^\d+$/.test(suffix) && Number.isSafeInteger(pid) && pid > 0 && !runtimeProcessIsAlive(pid);
    })
    .map(async (entry) => {
      const dirPath = path.join(parent, entry.name);
      const { PENDING_CLEANUP_FILE, assertRuntimeIdentity, removeMarkedRuntime } = require("./core/desktop-shutdown.js");
      const stat = await fsp.lstat(dirPath).catch(() => null);
      if (!stat?.isDirectory() || stat.isSymbolicLink()) return;
      const owner = { runtimeDir: dirPath, identity: stat, realPath: await fsp.realpath(dirPath) };
      const pid = Number(entry.name.slice(prefix.length));
      const markerPath = path.join(dirPath, PENDING_CLEANUP_FILE);
      const markerStat = await fsp.lstat(markerPath).catch(() => null);
      let marked = false;
      if (markerStat?.isFile() && !markerStat.isSymbolicLink() && markerStat.size <= 256) {
        const marker = await fsp.readFile(markerPath, "utf8").then(JSON.parse).catch(() => null);
        marked = marker?.schema === 1 && marker.pid === pid && marker.dev === stat.dev && marker.ino === stat.ino;
      }
      if ((marked || stat.mtimeMs < cutoff) && !runtimeProcessIsAlive(pid)
        && await assertRuntimeIdentity(owner)) {
        if (marked) await removeMarkedRuntime(owner);
        else await fsp.rm(dirPath, { recursive: true, force: true });
      }
    }));
}

// Each result owns a unique resource directory, even when download names match.
async function findMarkdownAssetsDir(mdPath) {
  const assetsDir = `${mdPath}.assets`;
  try {
    const stat = await fsp.stat(assetsDir);
    if (stat.isDirectory()) return assetsDir;
  } catch {
    // no assets dir
  }
  return null;
}

// 列出 assets 目录内的文件，生成相对 md 下载 URL 的资产清单。
async function listDownloadAssets(assetsDir, downloadUrl) {
  const names = await fsp.readdir(assetsDir).catch(() => []);
  const assets = [];
  for (const name of names) {
    const filePath = path.join(assetsDir, name);
    const stat = await fsp.stat(filePath).catch(() => null);
    if (!stat || !stat.isFile()) continue;
    assets.push({
      name,
      url: `${downloadUrl}/asset/${encodeURIComponent(name)}`
    });
  }
  return assets;
}

let cachedTools = null;
let cachedToolDetails = {};
let toolsPromise = null;
let officeProbePromise = null;

async function refreshOfficeCapability() {
  const state = getOfficeState();
  if (state.status !== "ready") {
    cachedToolDetails.libreoffice = {
      enabled: false, status: state.status,
      ...(state.error ? { errorCode: state.error.code, messages: state.error.messages, details: state.error.details } : {})
    };
    officeProbePromise = null;
    return false;
  }
  if (!officeProbePromise) {
    officeProbePromise = probeLibreOffice(LIBREOFFICE_PATH, { runtimeDir: RUNTIME_DIR }).then((probe) => {
      cachedToolDetails.libreoffice = { ...probe, status: probe.enabled ? "ready" : "failed" };
      return Boolean(probe.enabled);
    }).catch((error) => {
      cachedToolDetails.libreoffice = { enabled: false, status: "failed",
        errorCode: error.code || "OFFICE_ENGINE_START_FAILED", messages: error.messages, details: error.details };
      logger.warn("LibreOffice capability probe failed", error);
      return false;
    });
  }
  return officeProbePromise;
}

async function getTools({ includeOffice = true } = {}) {
  if (!toolsPromise) toolsPromise = (async () => {
    const pandocExecutable = pandocPath();
    let pandocEnabled = false;
    try {
      if (!pandocExecutable || !fs.existsSync(pandocExecutable)) throw new Error("missing engine");
      const result = await run(pandocExecutable, ["--version"], { timeout: 10000, maxStdoutBytes: 64 * 1024 });
      const version = /^pandoc\s+(\S+)/m.exec(result.stdout)?.[1];
      if (!version) throw new Error("invalid engine response");
      pandocEnabled = true;
      cachedToolDetails.pandoc = { enabled: true, version, executable: pandocExecutable };
    } catch {
      cachedToolDetails.pandoc = {
        enabled: false, errorCode: "MARKDOWN_ENGINE_MISSING",
        messages: { zhCN: "Markdown 文档引擎缺失或无法启动；Word/PDF 转换暂不可用，请修复安装。", enUS: "The Markdown document engine is missing or cannot start. Repair the installation to enable Word/PDF conversion." }
      };
    }
    cachedToolDetails.pdfStructure = await getStructuredPdfAvailability();
    return {
      ffmpeg: await commandExists(FFMPEG_PATH),
      libreoffice: false,
      pandoc: pandocEnabled,
      poppler: await commandExists(PDFTOPPM_PATH, ["-v"]),
      ocr: ocrAvailable(),
      pdf: true,
      pdfStructure: Boolean(cachedToolDetails.pdfStructure.enabled),
      sharp: true
    };
  })();
  // PDF target discovery has no Office dependency. Leave the shared Office
  // probe and its cached diagnostics untouched; full capability/conversion
  // requests still await the verified engine result below.
  if (!includeOffice) return { ...await toolsPromise };
  const [baseTools, officeEnabled] = await Promise.all([toolsPromise, refreshOfficeCapability()]);
  cachedTools = { ...baseTools, libreoffice: officeEnabled };
  return { ...cachedTools };
}

async function getToolDiagnostics() {
  const tools = await getTools();
  return {
    ffmpeg: { enabled: tools.ffmpeg, executable: FFMPEG_PATH },
    libreoffice: { ...cachedToolDetails.libreoffice, executable: LIBREOFFICE_PATH },
    pandoc: { ...cachedToolDetails.pandoc },
    poppler: { enabled: tools.poppler, executable: PDFTOPPM_PATH },
    ocr: { enabled: tools.ocr, version: require("tesseract.js/package.json").version },
    pdfjs: { enabled: tools.pdf, version: require("pdfjs-dist/package.json").version },
    pdfStructure: { ...cachedToolDetails.pdfStructure },
    sharp: { enabled: tools.sharp, version: sharp.versions.sharp },
    cr2: { enabled: Boolean(CR2_DECODER_PATH || DCRAW_PATH), executable: CR2_DECODER_PATH || DCRAW_PATH, cameraWhiteBalance: true }
  };
}

// 同源校验：与本次请求实际使用的 Host 头比对，因此绑定到 127.0.0.1 之外的地址也成立。
function requestOriginAllowed(value, req) {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return url.host.toLowerCase() === String(req.headers.host || "").toLowerCase();
  } catch {
    return false;
  }
}

// 允许的来源：同源，或出现在 FLYINGMOUSE_CORS_ORIGINS 白名单里（前后端分离部署）。
function isAllowedOrigin(value, req) {
  if (!value) return false;
  const origins = resolveCorsOrigins();
  if (origins.length) {
    const normalized = String(value).replace(/\/$/, "");
    if (allowsAnyCorsOrigin(origins) || origins.includes(normalized)) return true;
  }
  return requestOriginAllowed(value, req);
}

function assertTrustedRequest(req, res, next) {
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  if (origin && !isAllowedOrigin(origin, req)) {
    res.status(403).json({ error: "拒绝跨站请求。" });
    return;
  }
  if (referer && !isAllowedOrigin(referer, req)) {
    res.status(403).json({ error: "拒绝跨站请求。" });
    return;
  }
  next();
}

function tokenMatches(supplied, expected) {
  const a = Buffer.from(String(supplied || ""), "utf8");
  const b = Buffer.from(String(expected || ""), "utf8");
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// 鉴权：两种凭据任一通过即可
//   1. FLYINGMOUSE_AUTH_TOKEN（静态共享令牌，本机/内网简单场景）
//   2. 云平台统一门户签发的 access token（FLYINGMOUSE_PORTAL_URL 启用）
// 统一的未登录响应：带标准 WWW-Authenticate，前端可据此回到登录页。
function rejectUnauthorized(res, message, code) {
  res.setHeader("WWW-Authenticate", 'Bearer realm="file-conversion"');
  res.status(401).json({ error: message, errorCode: code });
}

async function requireAuthToken(req, res, next) {
  const expected = resolveAuthToken();
  const portal = portalEnabled();
  if (!expected && !portal) return next();

  const header = String(req.headers.authorization || "");
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const supplied = bearer || String(req.query?.token || "");

  if (expected && tokenMatches(supplied, expected)) return next();

  if (portal) {
    try {
      const result = await verifyAccessToken(supplied);
      if (result.ok) {
        req.portalClaims = result.claims;
        // 已登录会话的兜底落库（节流，不影响响应）
        if (database.dbConfigured()) void usersRepo.touchFromClaims(result.claims, req);
        return next();
      }
      rejectUnauthorized(res, result.message, result.code);
      return;
    } catch (error) {
      logger.warn("门户验签失败", error);
      res.status(503).json({ error: "门户认证服务不可用。", errorCode: "PORTAL_UNAVAILABLE" });
      return;
    }
  }

  rejectUnauthorized(res, "需要访问令牌。", "AUTH_TOKEN_REQUIRED");
}

app.use((_req, res, next) => {
  res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  next();
});

// 跨域：仅当 FLYINGMOUSE_CORS_ORIGINS 配置了来源时才回 CORS 头。
// 前后端分离部署（前端在另一端口/域名/静态站）时，把前端来源写进白名单即可。
function applyCorsHeaders(req, res) {
  const origins = resolveCorsOrigins();
  if (!origins.length) return false;
  const origin = String(req.headers.origin || "");
  const allowed = allowsAnyCorsOrigin(origins)
    ? "*"
    : (origin && origins.includes(origin.replace(/\/$/, "")) ? origin : "");
  if (!allowed) return false;
  res.setHeader("Access-Control-Allow-Origin", allowed);
  if (allowed !== "*") res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-FlyingMouse-Progress-Id");
  res.setHeader("Access-Control-Max-Age", "600");
  return true;
}

app.use((req, res, next) => {
  const allowed = applyCorsHeaders(req, res);
  // 预检请求在路由之前直接结束；未授权的来源继续走后续校验并得到 403。
  if (req.method === "OPTIONS" && allowed) {
    res.status(204).end();
    return;
  }
  next();
});

// 前端为 Vue + Vite 项目：只服务构建产物 frontend/dist。
// 该目录不入库，首次运行需 npm --prefix frontend ci && npm --prefix frontend run build。
// 纯 API 部署（前端另外托管）时用 FLYINGMOUSE_SERVE_FRONTEND=0 关闭静态托管。
const FRONTEND_DIST = path.join(ROOT, "..", "..", "frontend", "dist");
const SERVE_FRONTEND = servesFrontend();
const FRONTEND_BUILT = SERVE_FRONTEND && fs.existsSync(path.join(FRONTEND_DIST, "index.html"));

function missingFrontendPage() {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>FlyingMouse Format — 前端未构建</title>
<style>body{font-family:system-ui,"Segoe UI",sans-serif;max-width:720px;margin:60px auto;padding:0 20px;line-height:1.7;color:#222}
code{background:#f3f3f3;padding:2px 6px;border-radius:4px}pre{background:#f6f6f6;padding:14px;border-radius:8px;overflow:auto}
h1{font-size:20px}@media(prefers-color-scheme:dark){body{background:#1b1b1b;color:#eee}code,pre{background:#2a2a2a}}</style>
</head><body>
<h1>前端尚未构建 / Frontend bundle is missing</h1>
<p>后端已启动，但 <code>frontend/dist</code> 不存在。该构建产物不随仓库发布，需要先生成。</p>
<pre>npm --prefix frontend ci
npm --prefix frontend run build</pre>
<p>完成后刷新本页即可。<br>Run the commands above, then reload this page.</p>
</body></html>`;
}

if (SERVE_FRONTEND && !FRONTEND_BUILT) {
  logger.warn("Frontend bundle missing. Run: npm --prefix frontend ci && npm --prefix frontend run build");
}

app.use((req, res, next) => {
  if (!SERVE_FRONTEND || FRONTEND_BUILT || req.method !== "GET") return next();
  if (req.path.startsWith("/api/") || req.path.startsWith("/downloads") || req.path.startsWith("/previews")) return next();
  res.status(503).type("html").send(missingFrontendPage());
});
if (SERVE_FRONTEND) app.use(express.static(FRONTEND_DIST));

/* ---------------- 门户登录认证 ----------------
 * 公开的只有两项：登录页用来判断是否需要登录的 /api/auth/config，以及登录本身。
 * 其余所有接口（含 /、/api/*、/downloads/*、/previews/*）一律在鉴权之后才注册。
 */

app.get("/api/auth/config", (_req, res) => {
  res.json({
    portal: portalEnabled(),
    portalUrl: portalEnabled() ? portalUrl() : "",
    sharedToken: Boolean(resolveAuthToken())
  });
});

// 只有登录接口在鉴权前解析请求体，未登录的大请求体不会被处理。
app.post("/api/auth/login", express.json({ limit: "64kb" }), async (req, res) => {
  if (!portalEnabled()) {
    res.status(501).json({
      error: "未启用门户登录：后端没有设置 FLYINGMOUSE_PORTAL_URL（可写在项目根的 .env 里）。",
      errorCode: "PORTAL_DISABLED"
    });
    return;
  }
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!username || !password) {
    res.status(400).json({ error: "请输入账号和密码。", errorCode: "CREDENTIALS_REQUIRED" });
    return;
  }

  try {
    const { status, body } = await portalLogin(username, password);
    // 门户统一响应壳：{ code, message, data }，成功时 code=0 且 token 在 data 里。
    // 也兼容不带壳的裸对象，避免门户版本差异导致解析失败。
    const raw = body || {};
    const payload = raw.data && typeof raw.data === "object" ? raw.data : raw;
    const code = raw.code != null ? String(raw.code) : "";
    const succeeded = (raw.code === undefined || raw.code === 0) && typeof payload.access_token === "string" && payload.access_token;
    if (status === 200 && succeeded) {
      logger.info(`Portal login ok: ${username}`);
      // 登录成功即落库（用户表）；失败只记日志，不影响登录
      if (database.dbConfigured() && payload.user) {
        usersRepo.recordLogin(payload.user, req)
          .catch((error) => logger.warn(`写入用户表失败: ${error.code || error.message}`));
      }
      res.json({ access_token: payload.access_token, expires_in: payload.expires_in, user: payload.user });
      return;
    }

    const portalFault = /^5\d{3}$/.test(code);
    logger.warn(`Portal login rejected: ${username} (HTTP ${status}, code=${code}, message=${raw.message || ""})`);
    if (portalFault) {
      logger.warn(`Portal internal error body: ${JSON.stringify(raw).slice(0, 600)}`);
      res.status(502).json({
        error: `门户内部错误（${code}）：${raw.message || "请稍后重试"}。这不是本服务的配置问题，请把此信息反馈给门户管理员。`,
        errorCode: code,
        portalFault: true
      });
      return;
    }

    const clientError = status === 200 || status === 400 || status === 401 || status === 403;
    res.status(clientError ? 401 : (status >= 500 ? 502 : status)).json({
      error: raw.message || "登录失败，请检查账号密码。",
      errorCode: code || "PORTAL_LOGIN_FAILED"
    });
  } catch (error) {
    logger.warn("门户登录请求失败", error);
    res.status(503).json({ error: "无法连接门户认证服务。", errorCode: "PORTAL_UNAVAILABLE" });
  }
});

// 静态资源（页面与图片）保持公开；其后所有 API / 下载 / 预览都需要鉴权。
// 登录接口已在上面单独注册，这里之后的全部路由都受保护。
app.use(requireAuthToken);

// 请求体解析放在鉴权之后：未登录的请求不会进入 body 解析/上传流程。
app.use(express.json());

// 默认是纯 API：登录后直接打开后端端口时给出前端的启动方式。
if (!SERVE_FRONTEND) {
  app.get("/", (_req, res) => {
    res.json({
      service: "file-conversion API",
      message: "前端未由本进程托管（前后端分离模式）。开发时运行 npm --prefix frontend run dev；生产时托管 frontend/dist。",
      capabilities: "/api/capabilities"
    });
  });
}

app.get("/api/auth/me", (req, res) => {
  const claims = req.portalClaims;
  if (!claims) {
    // 用静态共享令牌进来的请求没有门户身份。
    res.json({ user: null, sharedToken: true });
    return;
  }
  res.json({
    user: {
      id: claims.sub ?? claims.uid ?? null,
      // 门户 JWT 用短字段名：uname / ut。
      username: claims.uname ?? claims.username ?? claims.name ?? null,
      role: claims.role ?? null,
      user_type: claims.ut ?? claims.user_type ?? null,
      exp: claims.exp ?? null,
      issuer: claims.iss ?? null
    }
  });
});

app.post("/api/auth/logout", async (req, res) => {
  const header = String(req.headers.authorization || "");
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (portalEnabled() && token && !tokenMatches(token, resolveAuthToken())) {
    try {
      await portalLogout(token);
    } catch (error) {
      logger.warn("门户登出请求失败", error);
    }
  }
  res.json({ ok: true });
});

/* ---------------- 已保存文件（MinIO + MySQL） ---------------- */

function storageUserId(req) {
  const claims = req.portalClaims;
  return claims ? (claims.sub ?? "shared") : "shared";
}

// 转换成功后把结果存到 MinIO 并写索引；失败只影响“是否已保存”。
async function persistResult(req, meta) {
  if (!savingEnabled()) return {};
  const result = await saveConversionResult(req, meta);
  if (result.saved) {
    logger.info(`Saved to storage: ${meta.name} (fileId=${result.fileId})`);
    return { saved: true, savedFileId: result.fileId, savedDownloadUrl: `/api/files/${result.fileId}/download` };
  }
  logger.warn(`Not saved: ${meta.name} reason=${result.reason}`);
  return { saved: false, saveError: result.reason };
}

function storageUnavailable(res) {
  res.status(503).json({
    error: "文件存储未启用：需要配置 MinIO 与 MySQL（见 .env / .env.local）。",
    errorCode: "STORAGE_DISABLED"
  });
}

// 我的文件列表：分页 + 按文件名搜索
app.get("/api/files", async (req, res) => {
  if (!savingEnabled()) return storageUnavailable(res);
  try {
    const page = Math.max(Number(req.query?.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query?.pageSize) || 20, 1), 100);
    const query = String(req.query?.q || "").trim().slice(0, 100);
    const retainDays = retentionDays();
    const result = await filesRepo.listFiles(storageUserId(req), { page, pageSize, query });
    res.json({
      total: result.total,
      usedBytes: result.usedBytes,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
      query: result.query,
      retainDays,
      items: result.items.map((item) => {
        const created = new Date(item.created_at).getTime();
        const expires = created + retainDays * 24 * 3600 * 1000;
        return {
          ...item,
          sizeBytes: Number(item.size_bytes),
          expiresAt: new Date(expires).toISOString(),
          daysLeft: Math.max(0, Math.ceil((expires - Date.now()) / (24 * 3600 * 1000))),
          downloadUrl: `/api/files/${item.id}/download`
        };
      })
    });
  } catch (error) {
    logger.error("列出已保存文件失败", error);
    res.status(503).json({ error: "读取文件索引失败。", errorCode: "STORAGE_UNAVAILABLE" });
  }
});

// 下载：302 到 MinIO 预签名地址，不经过后端带宽
app.get("/api/files/:id/download", async (req, res) => {
  if (!savingEnabled()) return storageUnavailable(res);
  try {
    const file = await filesRepo.findFile(storageUserId(req), String(req.params.id));
    if (!file) {
      res.status(404).json({ error: "文件不存在或不属于当前账号。", errorCode: "FILE_NOT_FOUND" });
      return;
    }
    // ?disposition=inline 供预览使用（浏览器内显示），默认附件下载
    const inline = String(req.query?.disposition || "").toLowerCase() === "inline";
    const url = await minio.signedDownloadUrl(file.object_key, {
      downloadName: file.name,
      inline,
      expiresIn: Number(process.env.FLYINGMOUSE_S3_URL_TTL || 600)
    });
    res.redirect(302, url);
  } catch (error) {
    logger.error("生成下载地址失败", error);
    res.status(503).json({ error: "生成下载地址失败。", errorCode: "STORAGE_UNAVAILABLE" });
  }
});

// PDF 预览：按页渲染成 PNG（poppler），前端滚动懒加载，整份文档都能看
const PREVIEW_IMAGE_DIR = path.join(RUNTIME_DIR, "file-previews");
const PREVIEW_MAX_PAGES = 300;
// 超过这个体积就不做逐页渲染（整个 PDF 要先落到临时盘），提示用户下载查看
const PREVIEW_MAX_BYTES = Number(process.env.FLYINGMOUSE_PREVIEW_MAX_BYTES) || 200 * 1024 * 1024;

async function ensureLocalPdf(file) {
  await fsp.mkdir(PREVIEW_IMAGE_DIR, { recursive: true });
  const pdfPath = path.join(PREVIEW_IMAGE_DIR, `${file.id}.pdf`);
  if (!fs.existsSync(pdfPath)) {
    await minio.downloadToFile(file.object_key, pdfPath);
  }
  return pdfPath;
}

async function pdfPageCount(file) {
  const pdfPath = await ensureLocalPdf(file);
  try {
    const document = await PDFDocument.load(await fsp.readFile(pdfPath), { ignoreEncryption: true });
    return Math.min(Math.max(document.getPageCount(), 1), PREVIEW_MAX_PAGES);
  } catch {
    // 加密或损坏的 PDF 只尝试首页
    return 1;
  }
}

async function renderPdfPage(file, pageNumber) {
  await fsp.mkdir(PREVIEW_IMAGE_DIR, { recursive: true });
  const imagePath = path.join(PREVIEW_IMAGE_DIR, `${file.id}-p${pageNumber}.png`);
  if (fs.existsSync(imagePath)) return imagePath;
  const pdfPath = await ensureLocalPdf(file);
  await execFileAsync(PDFTOPPM_PATH, [
    "-png", "-f", String(pageNumber), "-l", String(pageNumber), "-r", "110",
    "-singlefile", pdfPath, path.join(PREVIEW_IMAGE_DIR, `${file.id}-p${pageNumber}`)
  ], { timeout: 60000 });
  return imagePath;
}

/** 预览缓存按小时过期（可随时重新生成，不占长期空间）。 */
async function cleanupPreviewCache({ maxAgeMs = 60 * 60 * 1000 } = {}) {
  const cutoff = Date.now() - maxAgeMs;
  const names = await fsp.readdir(PREVIEW_IMAGE_DIR).catch(() => []);
  await Promise.all(names.map(async (name) => {
    const full = path.join(PREVIEW_IMAGE_DIR, name);
    const stat = await fsp.stat(full).catch(() => null);
    if (stat && stat.mtimeMs < cutoff) {
      await fsp.rm(full, { force: true, recursive: true }).catch(() => {});
    }
  }));
}

// 同时渲染的 PDF 页数上限，避免多个请求各起一个 pdftoppm 把 CPU 打满
const PREVIEW_RENDER_LIMIT = Math.max(Number(process.env.FLYINGMOUSE_PREVIEW_CONCURRENCY) || 2, 1);
let previewRenderActive = 0;

async function withPreviewSlot(task) {
  while (previewRenderActive >= PREVIEW_RENDER_LIMIT) {
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  previewRenderActive += 1;
  try {
    return await task();
  } finally {
    previewRenderActive -= 1;
  }
}

function isPdfFile(file) {
  return String(file.mime_type || "").includes("pdf") || String(file.ext || "").toLowerCase() === "pdf";
}

// PDF 页数（前端据此渲染全部页面）
app.get("/api/files/:id/preview/meta", async (req, res) => {
  if (!savingEnabled()) return storageUnavailable(res);
  try {
    const file = await filesRepo.findFile(storageUserId(req), String(req.params.id));
    if (!file) {
      res.status(404).json({ error: "文件不存在或不属于当前账号。", errorCode: "FILE_NOT_FOUND" });
      return;
    }
    if (!isPdfFile(file)) {
      res.json({ kind: "unsupported", pages: 0 });
      return;
    }
    if (Number(file.size_bytes) > PREVIEW_MAX_BYTES) {
      res.json({ kind: "too-large", pages: 0, sizeBytes: Number(file.size_bytes) });
      return;
    }
    const pages = await pdfPageCount(file);
    res.json({ kind: "pdf", pages, truncated: pages >= PREVIEW_MAX_PAGES });
  } catch (error) {
    logger.warn("读取 PDF 页数失败", error);
    res.status(500).json({ error: "读取页数失败。", errorCode: "PREVIEW_FAILED" });
  }
});

// PDF 单页图片；?page=N 默认第 1 页
app.get("/api/files/:id/preview", async (req, res) => {
  if (!savingEnabled()) return storageUnavailable(res);
  try {
    const file = await filesRepo.findFile(storageUserId(req), String(req.params.id));
    if (!file) {
      res.status(404).json({ error: "文件不存在或不属于当前账号。", errorCode: "FILE_NOT_FOUND" });
      return;
    }
    if (!isPdfFile(file)) {
      res.status(415).json({ error: "仅 PDF 支持图片预览。", errorCode: "PREVIEW_UNSUPPORTED" });
      return;
    }
    if (Number(file.size_bytes) > PREVIEW_MAX_BYTES) {
      res.status(413).json({ error: "文件过大，暂不支持在线预览。", errorCode: "PREVIEW_TOO_LARGE" });
      return;
    }
    const total = await pdfPageCount(file);
    const page = Math.min(Math.max(Number(req.query?.page) || 1, 1), total);
    const imagePath = await withPreviewSlot(() => renderPdfPage(file, page));
    res.type("png").setHeader("Cache-Control", "private, max-age=600");
    res.sendFile(imagePath);
  } catch (error) {
    logger.warn("生成 PDF 预览失败", error);
    res.status(500).json({ error: "生成预览失败。", errorCode: "PREVIEW_FAILED" });
  }
});
// 删除：硬删除，对象和索引一起移除
app.delete("/api/files/:id", async (req, res) => {
  if (!savingEnabled()) return storageUnavailable(res);
  try {
    const userId = storageUserId(req);
    const file = await filesRepo.findFile(userId, String(req.params.id));
    if (!file) {
      res.status(404).json({ error: "文件不存在或不属于当前账号。", errorCode: "FILE_NOT_FOUND" });
      return;
    }
    await minio.removeObject(file.object_key).catch((error) => logger.warn("删除对象失败", error));
    await filesRepo.hardDelete(userId, String(req.params.id));
    logger.info(`File deleted by user: ${file.name} (${file.id})`);
    res.json({ ok: true, id: String(req.params.id) });
  } catch (error) {
    logger.error("删除文件失败", error);
    res.status(503).json({ error: "删除失败。", errorCode: "STORAGE_UNAVAILABLE" });
  }
});

/* ---------------- 过期清理（硬删除） ---------------- */

function retentionDays() {
  const value = Number(process.env.FLYINGMOUSE_RETENTION_DAYS);
  return Number.isFinite(value) && value > 0 ? value : 30;
}

let retentionTimer = null;

/**
 * 清理超过保留期的文件：先删 MinIO 对象，再删数据库记录。
 * 单次最多处理 200 条，避免一次扫太多。
 */
async function purgeExpiredFiles() {
  if (!savingEnabled()) return 0;
  const days = retentionDays();
  let removed = 0;
  try {
    const rows = await filesRepo.findExpired(days, 200);
    for (const row of rows) {
      await minio.removeObject(row.object_key).catch((error) => logger.warn(`清理对象失败 ${row.object_key}`, error));
      await filesRepo.deleteById(row.id);
      removed += 1;
    }
    if (removed) logger.info(`Retention: removed ${removed} file(s) older than ${days} days`);
  } catch (error) {
    logger.warn(`过期清理失败: ${error.code || error.message}`);
  }
  return removed;
}

function startRetentionTimer() {
  if (retentionTimer) return;
  // 启动后先跑一次，之后每小时一次
  purgeExpiredFiles().catch(() => {});
  retentionTimer = setInterval(() => { purgeExpiredFiles().catch(() => {}); }, 60 * 60 * 1000);
  retentionTimer.unref?.();
}

function resourceErrorPayload(error) {
  return {
    error: error.message,
    errorCode: error.errorCode,
    messages: error.messages,
    details: error.details
  };
}

function normalizeResourceError(error) {
  if (error instanceof ResourceLimitError) return error;
  if (/^Input image exceeds pixel limit\b/i.test(String(error?.message || ""))) {
    return new ResourceLimitError("IMAGE_PIXELS_EXCEEDED");
  }
  if (error?.code === "LIMIT_FILE_COUNT") {
    return new ResourceLimitError("UPLOAD_FILE_COUNT_EXCEEDED", { limitFiles: LIMITS.maxUploadFiles });
  }
  if (error?.code === "LIMIT_FILE_SIZE") {
    return new ResourceLimitError("UPLOAD_FILE_SIZE_EXCEEDED", { limitGiB: MAX_UPLOAD_BYTES / 1024 ** 3 });
  }
  return error;
}

function sendResourceError(res, error) {
  error = normalizeResourceError(error);
  if (!(error instanceof ResourceLimitError)) return false;
  res.status(413).json(resourceErrorPayload(error));
  return true;
}

app.get("/api/capabilities", async (_req, res) => {
  const tools = await getTools();
  res.json({
    tools,
    platform: platformCapabilities(),
    toolDetails: cachedToolDetails,
    maxUploadBytes: MAX_UPLOAD_BYTES,
    limits: LIMITS,
    groups: {
      image: { inputs: [...imageInput, ...designInput, ...(DCRAW_PATH ? rawInput : [])].sort(), targets: [...imageFormatTargets, ...(tools.ffmpeg ? imageVideoTargets : []), ...(tools.ocr ? imageOcrTargets : [])], experimentalInputs: [...(experimentalInputsByCategory.image || []), ...(DCRAW_PATH ? rawInput : [])].sort() },
      text: { inputs: [...textInput].sort(), targets: [...textTargets, ...(tools.libreoffice ? ["pdf"] : []), "docx"] },
      subtitle: { inputs: [...config.subtitleInput], targets: config.subtitleTargets },
      document: { inputs: [...documentInput].sort(), targets: documentTargets, experimentalInputs: experimentalInputsByCategory.document },
      spreadsheet: { inputs: [...spreadsheetInput].sort(), targets: spreadsheetTargets, experimentalInputs: experimentalInputsByCategory.spreadsheet },
      presentation: { inputs: [...presentationInput].sort(), targets: presentationTargets, experimentalInputs: experimentalInputsByCategory.presentation },
      pdf: { inputs: [...pdfInput].sort(), targets: [...pdfTextTargets, ...(tools.poppler ? [...pdfImageTargets, "pdf"] : [])] },
      audio: { inputs: [...audioInput].sort(), targets: mediaAudioTargets, experimentalInputs: experimentalInputsByCategory.audio },
      video: { inputs: [...videoInput].sort(), targets: mediaTargets },
      any: { inputs: ["*"], targets: [] }
    },
    optional: [
      { name: "LibreOffice", enabled: tools.libreoffice, formats: ["doc", "docx", "xls", "xlsx", "ppt", "pptx", "wps", "pdf"] },
      { name: "Pandoc Markdown", enabled: tools.pandoc, formats: ["md", "docx", "pdf"] },
      { name: "PDF structure and scanned tables", enabled: tools.pdfStructure, formats: ["pdf", "xlsx", "docx"], limits: cachedToolDetails.pdfStructure?.limits },
      { name: "Poppler PDF renderer", enabled: tools.poppler, formats: ["pdf", "png", "jpg"] },
      { name: "Tesseract OCR", enabled: tools.ocr, formats: ["image", "pdf", "txt"] }
    ]
  });
});

app.post("/api/targets", assertTrustedRequest, async (req, res) => {
  const ext = normalizeExt(String(req.body?.extension || "").toLowerCase());
  const tools = await getTools({ includeOffice: categoryForExt(ext) !== "pdf" });
  res.json({ extension: ext, category: categoryForExt(ext), targets: targetsForExt(ext, tools), experimental: experimentalInputSet.has(ext) });
});

app.get("/api/conversion-progress/:id", assertTrustedRequest, conversionProgress.get);

app.post("/api/convert-images-to-pdf", assertTrustedRequest, conversionProgress.begin, upload.array("files"), conversionProgress.enter, async (req, res) => {
  const files = req.files || [];

  try {
    assertBatchBytes(files);
  } catch (error) {
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    if (sendResourceError(res, error)) return;
    throw error;
  }

  if (!files.length) {
    res.status(400).json({ error: "请先选择要合并为 PDF 的图片。" });
    return;
  }

  const imageFiles = files.map((file) => {
    const originalName = decodeUploadFileName(file.originalname);
    return {
      inputPath: file.path,
      originalName,
      category: categoryForExt(normalizeExt(extFromName(originalName)))
    };
  });

  // 空白页：前端队列里插入的空白页条目。blanks=0,3 表示在上传文件流（不含
  // 空白页）的第 0 个文件之前、第 3 个文件之后插入空白页；从后往前插入避免
  // 索引错位，PDF 生成时空白页输出纯白 A4 页。
  const blankAfter = (
    String(req.body?.blanks || "")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "")
      .map(Number)
      .filter((item) => Number.isInteger(item) && item >= 0 && item <= imageFiles.length)
  );
  // Equal positions represent consecutive pages and must not be deduplicated.
  for (const blankIndex of blankAfter.sort((a, b) => b - a)) {
    imageFiles.splice(blankIndex, 0, { inputPath: "", originalName: "", category: "image", blank: true });
  }

  if (imageFiles.some((file) => file.category !== "image")) {
    logger.warn(`Rejected images-to-pdf: non-image file included (${imageFiles.map((f) => f.originalName).join(", ")})`);
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    res.status(400).json({ error: "批量合并 PDF 只支持图片文件。请先移除非图片文件。" });
    return;
  }

  const firstBaseName = safeBaseName(imageFiles[0].originalName);
  // 拖入文件夹/选择目录转 PDF 时直接用文件夹名命名（folderName 由前端从
  // webkitRelativePath 或目录选择器传入），否则沿用「第一个文件等N个文件」。
  const folderName = String(req.body?.folderName || "").trim();
  const pdfBaseName = folderName ? safeBaseName(folderName) : firstBaseName;
  const combinedName = folderName
    ? `${pdfBaseName}.pdf`
    : (imageFiles.length > 1 ? `${firstBaseName}等${imageFiles.length}个文件.pdf` : `${firstBaseName}.pdf`);
  const outputPath = outputPathFor(combinedName, "pdf");
  const downloadName = outputNameFor(combinedName, "pdf");
  logger.info(`Images-to-PDF request: ${imageFiles.length} image(s) -> "${downloadName}"`);

  try {
    reportConversionProgress({ stage: "merging" });
    await withRequestCancellation(req, res, signal => convertImagesToPdf(imageFiles, outputPath, { signal }));
    reportConversionProgress({ stage: "validating" });
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    const mimeType = "application/pdf";
    const previewSize = (await fsp.stat(outputPath)).size;
    // A disconnected caller cannot receive or release this result. Complete all
    // asynchronous output checks before registering the owned download.
    if (req.aborted || res.destroyed) throw cancellationError();
    const registered = registerDownload(outputPath, downloadName, mimeType);
    logger.info(`Images-to-PDF succeeded: "${downloadName}"`);
    const saved = await persistResult(req, {
      filePath: outputPath,
      name: downloadName,
      mimeType,
      sourceName: combinedName,
      sourceExt: "images",
      targetExt: "pdf",
      kind: "images-to-pdf",
      sizeBytes: previewSize
    });
    conversionProgress.outputReady(req);
    res.json({
      ok: true,
      fileName: downloadName,
      category: "image",
      mimeType,
      ...registered,
      ...saved,
      previewSize
    });
  } catch (error) {
    logger.error(`Images-to-PDF failed: "${combinedName}"`, error);
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    await fsp.rm(outputPath, { force: true }).catch(() => {});
    if (!sendResourceError(res, error)) res.status(500).json({ error: error.message || "图片合并 PDF 失败。" });
  }
});

app.post("/api/merge-pdfs", assertTrustedRequest, conversionProgress.begin, upload.array("files"), conversionProgress.enter, async (req, res) => {
  const files = req.files || [];

  try {
    assertBatchBytes(files);
  } catch (error) {
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    if (sendResourceError(res, error)) return;
    throw error;
  }

  if (!files.length) {
    res.status(400).json({ error: "请先选择要合并的 PDF 文件。" });
    return;
  }

  const pdfFiles = files.map((file) => ({
    inputPath: file.path,
    originalName: decodeUploadFileName(file.originalname)
  }));

  if (pdfFiles.some((file) => normalizeExt(extFromName(file.originalName)) !== "pdf")) {
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    res.status(400).json({ error: "批量合并 PDF 只支持 PDF 文件。请先移除非 PDF 文件。" });
    return;
  }

  const firstBaseName = safeBaseName(pdfFiles[0].originalName);
  const combinedName = pdfFiles.length > 1 ? `${firstBaseName}等${pdfFiles.length}个文件.pdf` : `${firstBaseName}.pdf`;
  const outputPath = outputPathFor(combinedName, "pdf");
  const downloadName = outputNameFor(combinedName, "pdf");
  logger.info(`Merge-PDFs request: ${pdfFiles.length} PDF(s) -> "${downloadName}"`);

  try {
    reportConversionProgress({ stage: "merging" });
    for (const file of pdfFiles) await assertPdfInputHeader(file.inputPath, file.originalName);
    await withRequestCancellation(req, res, signal => mergePdfFiles(pdfFiles, outputPath, { signal }));
    reportConversionProgress({ stage: "validating" });
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    const mimeType = "application/pdf";
    const previewSize = (await fsp.stat(outputPath)).size;
    if (req.aborted || res.destroyed) throw cancellationError();
    const registered = registerDownload(outputPath, downloadName, mimeType);
    logger.info(`Merge-PDFs succeeded: "${downloadName}"`);
    const saved = await persistResult(req, {
      filePath: outputPath,
      name: downloadName,
      mimeType,
      sourceName: combinedName,
      sourceExt: "pdf",
      targetExt: "pdf",
      kind: "merge-pdfs",
      sizeBytes: previewSize
    });
    conversionProgress.outputReady(req);
    res.json({
      ok: true,
      fileName: downloadName,
      category: "pdf",
      mimeType,
      ...registered,
      ...saved,
      previewSize
    });
  } catch (error) {
    logger.error(`Merge-PDFs failed: "${combinedName}"`, error);
    await Promise.all(files.map((file) => fsp.rm(file.path, { force: true }).catch(() => {})));
    await fsp.rm(outputPath, { force: true }).catch(() => {});
    if (["PDF_ENCRYPTED_INPUT", "PDF_INVALID_INPUT"].includes(error.code)) {
      res.status(422).json({ error: error.message, errorCode: error.code, messages: error.messages });
      return;
    }
    if (!sendResourceError(res, error)) res.status(500).json({ error: error.message || "合并 PDF 失败。" });
  }
});

async function withRequestCancellation(req, res, operation) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const closed = () => { if (!res.writableFinished) abort(); };
  req.once("aborted", abort);
  res.once("close", closed);
  if (req.aborted || res.destroyed) abort();
  try {
    const result = await operation(controller.signal);
    throwIfCanceled(controller.signal);
    return result;
  } finally {
    req.removeListener("aborted", abort);
    res.removeListener("close", closed);
  }
}

app.post("/api/convert", assertTrustedRequest, conversionProgress.begin, upload.single("file"), conversionProgress.enter, async (req, res) => {
  let tools = await getTools();
  const file = req.file;
  const originalName = decodeUploadFileName(file?.originalname);
  const requestedTarget = normalizeExt(String(req.body.targetFormat || "").toLowerCase());

  if (!file) {
    res.status(400).json({ error: "请先选择一个文件。" });
    return;
  }

  if (!allTargets.has(requestedTarget)) {
    logger.warn(`Rejected convert request: unsupported target "${requestedTarget}" for "${originalName}"`);
    await fsp.rm(file.path, { force: true }).catch(() => {});
    res.status(400).json({ error: "目标格式暂不支持。", errorCode: "UNSUPPORTED_TARGET" });
    return;
  }

  const inputExt = normalizeExt(extFromName(originalName));
  const category = categoryForExt(inputExt);
  // A queued CLI/API Office conversion may arrive while the first Store launch
  // is still preparing its writable engine. Only this conversion waits; normal
  // capability requests and all unrelated formats remain responsive.
  if (!tools.libreoffice && targetsForExt(inputExt, { ...tools, libreoffice: true }).includes(requestedTarget)
    && !targetsForExt(inputExt, tools).includes(requestedTarget)) {
    try {
      reportConversionProgress({ stage: "queued" });
      await waitForOfficeReady();
      reportConversionProgress({ stage: "preparing" });
      tools = await getTools();
      if (!tools.libreoffice) {
        const detail = cachedToolDetails.libreoffice;
        throw Object.assign(new Error(detail.messages?.zhCN || "Office 引擎不可用，请修复安装。"), {
          code: detail.errorCode || "OFFICE_ENGINE_START_FAILED", messages: detail.messages, details: detail.details
        });
      }
    } catch (error) {
      await fsp.rm(file.path, { force: true }).catch(() => {});
      res.status(503).json({ error: error.message, errorCode: error.code, messages: error.messages, details: error.details });
      return;
    }
  }
  const allowedTargets = targetsForExt(inputExt, tools);
  logger.info(`Convert request: "${originalName}" (${inputExt}/${category}) -> ${requestedTarget} (${file.size} bytes)`);

  if (!allowedTargets.includes(requestedTarget)) {
    logger.warn(`Rejected convert request: ${category} file "${originalName}" cannot target ${requestedTarget}`);
    await fsp.rm(file.path, { force: true }).catch(() => {});
    res.status(400).json({ error: "这个源文件暂时不能转换成所选格式。", errorCode: "TARGET_UNAVAILABLE_FOR_SOURCE" });
    return;
  }

  const outputExt = outputExtFor(category, requestedTarget);
  const pdfAction = String(req.body?.pdfAction || "");
  // PDF→PDF 的加密/解密输出单个 .pdf，拆分输出 .pdf.zip（打包多页）
  const effectiveOutputExt = (category === "pdf" && requestedTarget === "pdf" && (pdfAction === "encrypt" || pdfAction === "decrypt"))
    ? "pdf"
    : outputExt;
  const outputPath = outputPathFor(originalName, requestedTarget, effectiveOutputExt);
  let downloadName = outputNameFor(originalName, requestedTarget, effectiveOutputExt);
  let conversionResult = { warnings: [] };

  try {
    reportConversionProgress({ stage: "converting" });
    if (category === "pdf") await assertPdfInputHeader(file.path, originalName);
    if (category === "image") {
      conversionResult = await convertImage(file.path, outputPath, requestedTarget, { inputName: originalName });
    } else if (category === "subtitle") {
      conversionResult = await convertSubtitle(file.path, outputPath, inputExt, requestedTarget);
    } else if (category === "text") {
      if (["epub", "mobi"].includes(inputExt)) {
        conversionResult = await convertEbook(file.path, outputPath, inputExt, requestedTarget, originalName);
      } else if (requestedTarget === "epub") {
        await withRequestCancellation(req, res, async signal => {
          const text = await readTextInput(file.path, { encoding: req.body?.textEncoding || "auto", signal });
          return convertTextToEpub(text, inputExt, originalName, outputPath, { signal });
        });
      } else {
        conversionResult = await convertText(file.path, outputPath, inputExt, requestedTarget, originalName);
      }
    } else if (category === "pdf") {
      conversionResult = await withRequestCancellation(req, res, async signal => {
        if (pdfImageTargets.includes(requestedTarget)) {
          // 单页直接出图；多页才打包，且包内页图带源文件名前缀，避免解压重名。
          const base = safeBaseName(originalName);
          const emitted = await emitPdfPageImages(file.path, base, requestedTarget, { signal });
          try {
            throwIfCanceled(signal);
            if (emitted.single) {
              await fsp.copyFile(emitted.files[0].filePath, outputPath);
              downloadName = `${base}.${requestedTarget}`;
            } else {
              reportConversionProgress({ stage: "converting" });
              await zipFiles(emitted.files.map((item) => ({ inputPath: item.filePath, archiveName: item.name })), outputPath);
              downloadName = `${base}.${requestedTarget}.zip`;
            }
          } finally {
            await emitted.cleanup().catch(() => {});
          }
          return;
        }
        return convertPdf(file.path, outputPath, requestedTarget, {
          signal,
          pdfAction,
          password: String(req.body?.password || ""),
          splitMode: String(req.body?.splitMode || "page"),
          groupSize: String(req.body?.groupSize || "1")
        });
      });
    } else if (category === "zip") {
      // zip 可能有两种内容：纯图片（转 PDF），或「Markdown + 图片」包（转 PDF/DOCX/HTML）。
      const markdownPackage = await extractMarkdownPackage(file.path);
      if (!markdownPackage) {
        // 没有 Markdown 时只支持「图片 zip -> PDF」，否则产物与目标格式不符
        if (requestedTarget !== "pdf") {
          throw Object.assign(
            new Error("这个 zip 里没有 Markdown 文件。zip 直接转换只支持两种内容：纯图片转 PDF，或把 .md 与图片一起打包后转 PDF/DOCX/HTML。"),
            { code: "MARKDOWN_PACKAGE_MISSING" }
          );
        }
        await convertZipImagesToPdf(file.path, outputPath);
      } else {
        try {
          conversionResult = await withRequestCancellation(req, res, () =>
            convertText(markdownPackage.markdownPath, outputPath, "md", requestedTarget, originalName));
        } finally {
          await fsp.rm(markdownPackage.dir, { recursive: true, force: true }).catch(() => {});
        }
      }
    } else if (category === "spreadsheet" && ["csv", "tsv"].includes(inputExt) && ["txt", "md", "json"].includes(requestedTarget)) {
      conversionResult = await convertText(file.path, outputPath, inputExt, requestedTarget, originalName);
    } else if (category === "spreadsheet" && ["csv", "tsv"].includes(inputExt) && ["epub", "xlsx", "html", "pdf"].includes(requestedTarget)) {
      // LO 的 csv/tsv 导入过滤器 headless 下假成功（exit 0 零输出），全部用自有实现
      if (requestedTarget === "epub") {
        await withRequestCancellation(req, res, async signal => {
          const tabular = await readTabularText(file.path, inputExt, { encoding: req.body?.textEncoding || "auto", signal });
          return convertTextToEpub(tabular, "csv", originalName, outputPath, { signal });
        });
      } else {
        const tabular = await readTabularText(file.path, inputExt);
        if (requestedTarget === "xlsx") await convertCsvToXlsx(tabular, outputPath);
        else if (requestedTarget === "html") await fsp.writeFile(outputPath, csvToHtmlTable(tabular), "utf8");
        else await convertCsvToPdf(tabular, outputPath);
      }
    } else if (category === "document" || category === "spreadsheet" || category === "presentation") {
      if (inputExt === "ofd") {
        // OFD（国标 GB/T 33190）走自有链路（ofd-convert.js → PDF），LibreOffice 打不开。
        // OFD 仅开放 PDF；校验所有页面后才允许注册下载结果。
        // originalName 用于扩展名校验（multer 临时文件无扩展名）。
        await withRequestCancellation(req, res, signal => convertOfdToPdf(file.path, outputPath, originalName, { signal }));
      } else if (category === "presentation" && ["png", "jpg"].includes(requestedTarget)) {
        await convertPresentationToImages(file.path, outputPath, originalName, requestedTarget);
      } else if (category === "presentation" && requestedTarget === "html") {
        await convertPresentationToHtml(file.path, outputPath, originalName);
      } else if (category === "document" && requestedTarget === "md") {
        await convertDocumentToMarkdown(file.path, outputPath, inputExt, originalName);
      } else if (category === "document" && requestedTarget === "txt") {
        await convertDocumentToText(file.path, outputPath, inputExt, originalName);
      } else {
        if (category === "spreadsheet" && inputExt === "xlsx" && requestedTarget === "csv") {
          conversionResult = await inspectXlsxForCsv(file.path);
        }
        await convertWithLibreOffice(file.path, outputPath, originalName, requestedTarget);
      }
    } else if (category === "audio" || category === "video") {
      const videoCodec = ["h264", "h265", "av1"].includes(String(req.body?.videoCodec || ""))
        ? String(req.body.videoCodec)
        : "h264";
      // 透明背景色：white / black / 十六进制色值（白名单在 alphaCompositeArgs 内校验）。
      const alphaBackground = String(req.body?.alphaBackground || "").trim() || "white";
      conversionResult = await withRequestCancellation(req, res, signal => convertMedia(
        file.path, outputPath, requestedTarget, category, { videoCodec, alphaBackground, inputExt, signal }
      ));
    } else {
      throw new Error("暂时无法识别这个文件类型。");
    }

    reportConversionProgress({ stage: "validating" });
    await fsp.rm(file.path, { force: true }).catch(() => {});
    let mimeType = mime.lookup(downloadName) || "application/octet-stream";
    // md 转换产物若带图片外置目录（*.assets/），把 md 和图片一起打包成 zip，
    // 否则用户只能拿到 md、图片链接全部失效（保存到 MinIO 也只存了 md）。
    let mdAssetsDir = null;
    if (requestedTarget === "md") {
      mdAssetsDir = await findMarkdownAssetsDir(outputPath);
      if (!mdAssetsDir) {
        // 有些来源（EPUB、HTML）把图片直接写成 data URI，统一外置成
        // <名字>.assets/ 后再按下面的逻辑打包，避免 md 出现超长 base64 单行。
        const rawMarkdown = await fsp.readFile(outputPath, "utf8").catch(() => "");
        if (/data:image\/[a-z0-9.+-]+;base64,/i.test(rawMarkdown)) {
          const mdBaseName = path.basename(downloadName, path.extname(downloadName)) || "document";
          const dir = `${outputPath}.assets`;
          const externalized = await externalizeMarkdownImages(rawMarkdown, dir, `${mdBaseName}.assets`);
          if (externalized.count) {
            await fsp.writeFile(outputPath, externalized.markdown, "utf8");
            mdAssetsDir = dir;
          }
        }
      }
    }
    let assets = mdAssetsDir ? await listDownloadAssets(mdAssetsDir, "") : null;
    let finalPath = outputPath;
    let finalName = downloadName;
    let packagedWarning = null;

    if (assets && assets.length) {
      const mdBase = path.basename(downloadName, path.extname(downloadName)) || "document";
      const zipPath = `${outputPath.replace(/\.md$/i, "")}.zip`;
      const entries = [{ inputPath: outputPath, archiveName: downloadName }];
      for (const asset of assets) {
        entries.push({
          inputPath: path.join(mdAssetsDir, asset.name),
          archiveName: `${mdBase}.assets/${asset.name}`
        });
      }
      await writeZipArchive(entries, zipPath);
      // zip 里已包含 md 与图片，原始的 md/assets 目录不再需要
      await fsp.rm(mdAssetsDir, { recursive: true, force: true }).catch(() => {});
      await fsp.rm(outputPath, { force: true }).catch(() => {});
      finalPath = zipPath;
      finalName = `${mdBase}.zip`;
      mimeType = "application/zip";
      mdAssetsDir = null;
      assets = null;
      packagedWarning = {
        code: "MARKDOWN_IMAGES_PACKAGED",
        messages: {
          zhCN: `文档含 ${entries.length - 1} 张图片，已与 Markdown 一起打包为 zip；解压后图片相对路径直接可用。`,
          enUS: `The document has ${entries.length - 1} image(s) packaged with the Markdown in a zip; relative image paths work after extracting.`
        }
      };
    }

    const previewSize = (await fsp.stat(finalPath)).size;
    // Finish every asynchronous output check before publication. A closed HTTP
    // response has no owner to receive/release a newly registered download.
    if (req.aborted || res.destroyed) throw cancellationError();
    const registered = registerDownload(finalPath, finalName, mimeType, { assetsDir: mdAssetsDir });
    if (assets) registered.assets = assets.map(asset => ({ ...asset, url: registered.downloadUrl + asset.url }));
    const payload = {
      ok: true,
      fileName: finalName,
      category,
      mimeType,
      ...registered,
      previewSize
    };
    if (packagedWarning) payload.warnings = [packagedWarning];
    if (Array.isArray(conversionResult?.warnings) && conversionResult.warnings.length) {
      payload.warnings = [...(payload.warnings || []), ...conversionResult.warnings];
    }
    if (experimentalInputSet.has(inputExt)) {
      payload.warnings = [...(payload.warnings || []), experimentalInputWarning(inputExt)];
    }
    logger.info(`Convert succeeded: "${originalName}" -> ${downloadName} (${requestedTarget})`);
    Object.assign(payload, await persistResult(req, {
      filePath: finalPath,
      name: finalName,
      mimeType,
      sourceName: originalName,
      sourceExt: inputExt,
      targetExt: requestedTarget,
      kind: "file",
      sizeBytes: previewSize
    }));
    conversionProgress.outputReady(req);
    res.json(payload);
  } catch (error) {
    error = normalizeResourceError(error);
    const isClientConversionError = [
      "CSV_PARSE_FAILED",
      "CONVERSION_CANCELED",
      "PDF_TABLE_OCR_REQUIRED",
      "PDF_TABLE_OCR_EMPTY",
      "PDF_STRUCTURE_MEMORY_INSUFFICIENT",
      "MEDIA_NO_AUDIO_TRACK",
      "MEDIA_MST_NOT_VIDEO",
      "MEDIA_INVALID_TRANSPORT_STREAM",
      "PDF_OCR_REQUIRED",
      "PDF_NATIVE_MATH_UNVERIFIED",
      "PDF_SCAN_COLUMNS_UNVERIFIED",
      "XML_JSON_PARSE_FAILED",
      "YAML_JSON_PARSE_FAILED",
      "PDF_ENCRYPT_UNAVAILABLE",
      "PDF_ENCRYPT_NO_PASSWORD",
      "PDF_ENCRYPTED_INPUT",
      "PDF_INVALID_INPUT",
      "PRESENTATION_HTML_EMPTY",
      "BMP_UNSUPPORTED_VARIANT",
      "JSON_CSV_PATH_COLLISION",
      "PDF_TABLE_OCR_LOW_QUALITY"
    ].includes(error?.code) || /^(?:MARKDOWN|EPUB|MOBI|OFD)_/.test(error?.code || "");
    const isResourceLimitError = error instanceof ResourceLimitError;
    const isOfficeEngineError = error instanceof OfficeEngineError || error instanceof OfficePreparationError;
    if (isClientConversionError || isResourceLimitError) logger.warn(`Convert rejected: "${originalName}" -> ${requestedTarget}`, error);
    else logger.error(`Convert failed: "${originalName}" -> ${requestedTarget}`, error);
    await fsp.rm(file.path, { force: true }).catch(() => {});
    await fsp.rm(outputPath, { force: true }).catch(() => {});
    await fsp.rm(`${outputPath}.assets`, { recursive: true, force: true }).catch(() => {});
    const payload = isResourceLimitError ? resourceErrorPayload(error) : { error: error.message || "转换失败。" };
    if (error?.code) payload.errorCode = error.code;
    if (error?.messages) payload.messages = error.messages;
    if (isOfficeEngineError) {
      payload.messages = error.messages;
      payload.details = error.details;
    }
    res.status(isResourceLimitError ? 413 : (isClientConversionError ? 422 : 500)).json(payload);
  }
});

app.post("/api/downloads/release", assertTrustedRequest, async (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 1000
    || ids.some(id => typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
    res.status(400).json({ error: "Invalid download IDs." });
    return;
  }
  await releaseDownloads([...new Set(ids)]);
  res.json({ ok: true });
});

app.get("/downloads/:id", (req, res) => {
  const item = downloads.get(req.params.id);
  if (!item || item.discarded) {
    res.status(404).send("File expired or not found.");
    return;
  }

  retainDownloadResponse(item, res);
  res.download(item.filePath, item.downloadName, (error) => {
    if (!error) return;
    if (!res.headersSent) res.status(500).send(error.message);
  });
});

// md 转换产物的图片外置文件下载：/downloads/<id>/asset/<name>。
// 只允许读取该 downloads 条目登记的 assets 目录内的文件，防止路径穿越。
app.get("/downloads/:id/asset/:name", async (req, res) => {
  const item = downloads.get(req.params.id);
  if (!item || item.discarded || !/^[A-Za-z0-9-]+$/.test(req.params.id)) {
    res.status(404).send("File expired or not found.");
    return;
  }
  const assetsDir = item.assetsDir;
  if (!assetsDir) {
    res.status(404).send("No assets for this download.");
    return;
  }
  const name = String(req.params.name || "");
  if (!name || name.includes("\\") || name.includes("/") || name === "." || name === "..") {
    res.status(400).send("Invalid asset name.");
    return;
  }
  const filePath = path.join(assetsDir, name);
  retainDownloadResponse(item, res);
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error("not a file");
  } catch {
    res.status(404).send("Asset not found.");
    return;
  }
  res.download(filePath, name, (error) => {
    if (!error) return;
    if (!res.headersSent) res.status(500).send(error.message);
  });
});

app.get("/previews/:id", (req, res) => {
  const item = downloads.get(req.params.id);
  if (!item || item.discarded || !/^[A-Za-z0-9-]+$/.test(req.params.id) || req.originalUrl.includes("?")) {
    res.status(404).send("File expired or not found.");
    return;
  }
  retainDownloadResponse(item, res);
  const inlineName = encodeURIComponent(path.basename(item.downloadName)).replaceAll("'", "%27");
  res.setHeader("Content-Type", item.mimeType || "application/octet-stream");
  res.setHeader("Content-Disposition", `inline; filename="preview"; filename*=UTF-8''${inlineName}`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (String(item.mimeType).includes("html")) {
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox");
  } else {
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'self'");
  }
  res.sendFile(path.resolve(item.filePath), (error) => {
    if (!error) return;
    if (!res.headersSent) res.status(500).send(error.message);
  });
});

app.use((error, _req, res, _next) => {
  if (sendResourceError(res, error)) return;
  // 请求体问题属于客户端错误：畸形 JSON / 超出大小限制不应报 500。
  if (error?.type === "entity.parse.failed") {
    res.status(400).json({ error: "请求体不是合法的 JSON。", errorCode: "INVALID_JSON_BODY" });
    return;
  }
  if (error?.type === "entity.too.large") {
    res.status(413).json({ error: "请求体超过允许的大小。", errorCode: "REQUEST_BODY_TOO_LARGE" });
    return;
  }
  logger.error("Unhandled server error", error);
  res.status(500).json({ error: error.message || "服务器出错。" });
});

let cleanupTimer = null;

// 优雅退出：先停止本次实例登记的子进程，再关 HTTP，最后清理独占临时目录并释放单实例锁。
function createShutdown({ server, lockPath = defaultLockPath(), timeoutMs = 5000 } = {}) {
  let started = null;
  return function shutdown(reason = "signal") {
    if (started) return started;
    started = (async () => {
      logger.info(`Shutting down (${reason})`);
      try { ownedTasks.stopAll(); } catch (error) { logger.warn("停止后台任务失败", error); }
      await new Promise((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        const timer = setTimeout(done, Math.min(timeoutMs, 4000));
        timer.unref?.();
        try { server.close(done); } catch { done(); }
      });
      if (cleanupTimer) { clearInterval(cleanupTimer); cleanupTimer = null; }
      try { purgeRuntimeDirsSync(); } catch (error) { logger.warn("退出清理临时目录失败", error); }
      releaseInstanceLock({ lockPath });
    })();
    return started;
  };
}

/**
 * 启动本地服务。
 * @param {number} port
 * @param {{ lock?: boolean, host?: string }} [options] 测试可关闭单实例锁
 */
async function startServer(port = DEFAULT_PORT, options = {}) {
  const host = options.host || resolveHost();
  const multiInstance = /^(1|true|yes)$/i.test(String(process.env.FLYINGMOUSE_ALLOW_MULTI_INSTANCE || ""));
  const wantsLock = options.lock !== false && !multiInstance;
  const lockPath = options.lockPath || defaultLockPath();

  // 对非回环地址开放时默认必须带令牌；显式声明 FLYINGMOUSE_ALLOW_INSECURE_REMOTE=1 才免鉴权。
  // 门户 JWT 在每次请求时都会校验，这种部署对外监听是安全的，
  // 不需要额外的共享令牌或 FLYINGMOUSE_ALLOW_INSECURE_REMOTE 开关。
  const portalAuthActive = portalEnabled();
  if (!isLoopbackHost(host) && !resolveAuthToken() && !portalAuthActive && !allowsInsecureRemote()) {
    const error = new Error(
      "监听地址不是本机回环地址，但未设置 FLYINGMOUSE_AUTH_TOKEN；为避免无认证对外提供服务，已拒绝启动。"
      + "确实要免鉴权开放（例如内网且已有网关鉴权），设置 FLYINGMOUSE_ALLOW_INSECURE_REMOTE=1。"
    );
    error.code = "AUTH_TOKEN_REQUIRED_FOR_REMOTE";
    throw error;
  }

  let lock = { acquired: true, lockPath };
  if (wantsLock) {
    lock = acquireInstanceLock({ lockPath, port });
    if (!lock.acquired) {
      const error = new Error(
        `已有实例在运行（PID ${lock.holder?.pid ?? "未知"}）。如需强制多开，设置 FLYINGMOUSE_ALLOW_MULTI_INSTANCE=1。`
      );
      error.code = "INSTANCE_LOCK_HELD";
      throw error;
    }
  }

  try {
    ensureDirs();
  } catch (error) {
    if (wantsLock) releaseInstanceLock({ lockPath });
    throw error;
  }

  logger.info(`Server starting (host: ${host}, runtime dir: ${RUNTIME_DIR}, engines: ffmpeg=${FFMPEG_PATH}, libreoffice=${LIBREOFFICE_PATH}, poppler=${PDFTOPPM_PATH}, tessdata=${TESSDATA_PATH})`);
  if (!cleanupTimer) {
    cleanupTimer = setInterval(() => {
      cleanupOldFiles().catch(() => {});
      cleanupPreviewCache().catch(() => {});
    }, 1000 * 60 * 20);
    cleanupTimer.unref();
  }
  // 启动时回收历史实例遗留的 runtime 目录（fire-and-forget，失败不影响启动）。
  purgeStaleRuntimeDirs().catch(() => {});

  // 文件保存能力（MinIO + MySQL）：可选，失败只记日志，不影响转换。
  if (savingEnabled()) {
    database.initSchema()
      .then(() => logger.info(`Database ready: ${database.dbConfig().host}:${database.dbConfig().port}/${database.dbConfig().database}`))
      .catch((error) => logger.warn(`Database unavailable (文件不会保存): ${error.code || error.message}`));
    minio.health()
      .then((info) => logger.info(`Object storage ready: ${info.endpoint}/${info.bucket}/${info.prefix}`))
      .catch((error) => logger.warn(`Object storage unavailable (文件不会保存): ${error.name || error.message}`));
    startRetentionTimer();
  } else {
    logger.info("File storage disabled (需要 FLYINGMOUSE_S3_* 与 FLYINGMOUSE_DB_USER)");
  }

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === "object" && address ? address.port : port;
      const shownHost = isLoopbackHost(host) ? "127.0.0.1" : host;
      // 监听 0.0.0.0 时列出局域网地址，方便直接发给同事。
      const lanUrls = host === "0.0.0.0" || host === "::" ? localAccessUrls(actualPort) : [];
      logger.info(`Server listening on http://${shownHost}:${actualPort}${lanUrls.length ? ` (LAN: ${lanUrls.join(", ")})` : ""}`);
      resolve({
        server,
        port: actualPort,
        host,
        lockPath,
        url: `http://${shownHost}:${actualPort}`,
        lanUrls,
        shutdown: createShutdown({ server, lockPath })
      });
    });
    server.on("error", (error) => {
      logger.error(`Server failed to start on port ${port}`, error);
      if (wantsLock) releaseInstanceLock({ lockPath });
      reject(error);
    });
  });
}

if (require.main === module) {
  startServer().then(({ url, lanUrls, shutdown }) => {
    console.log(`API ready at ${url}`);
    if (envFile.loaded) console.log(`Loaded config: ${path.basename(envFile.file)} (${envFile.keys.length} keys)`);
    if (portalEnabled()) {
      console.log(`Portal auth enabled: ${portalUrl()}`);
    } else if (resolveAuthToken()) {
      console.log("Shared token required (FLYINGMOUSE_AUTH_TOKEN).");
    } else {
      console.log("No authentication configured. Set FLYINGMOUSE_PORTAL_URL (or FLYINGMOUSE_AUTH_TOKEN) to require sign-in.");
    }
    if (!SERVE_FRONTEND) {
      console.log("Frontend is separate. In another terminal run:");
      console.log("  npm --prefix frontend run dev");
    }
    if (lanUrls?.length) {
      console.log("LAN access (same network):");
      for (const item of lanUrls) console.log(`  ${item}`);
      if (portalEnabled()) {
        console.log("Portal auth enabled: users must sign in with a portal account.");
      } else if (!resolveAuthToken()) {
        console.log("No FLYINGMOUSE_AUTH_TOKEN set: anyone on this network can use it.");
      }
    }
    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.on(signal, () => {
        shutdown(signal).finally(() => process.exit(0));
      });
    }
  }).catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = { app, startServer, createShutdown, createPdfjsLoader, getToolDiagnostics, isMissingPdfjsEntry, loadPdfjsModule, platformCapabilities, assertPdfTableOcrQuality, cleanupOldFiles, purgeRuntimeDirs, purgeRuntimeDirsSync, purgeStaleRuntimeDirs };
