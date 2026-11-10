import { computed, markRaw, reactive, ref, watch } from "vue";
import { t, language, setLanguage as applyLanguage } from "../i18n/index.js";
import { extensionOf, formatSize, usesTextEncoding } from "../lib/format.js";
import {
  preferredTarget, readPreferences, rememberTarget, writePreferences
} from "../lib/preferences.js";
import { initTheme, setTheme, themePreference } from "../lib/theme.js";
import {
  fetchCapabilities as apiCapabilities, fetchTargets, localizedWarnings, postWithProgress,
  releaseResultIds, withToken,
  fetchAuthConfig, loginRequest, fetchMe, logoutRequest, fetchPreviewBlob, fetchPreviewText,
  fetchFiles, deleteFile,
  setAuthToken, setUnauthorizedHandler,hasBootstrapToken, getAuthToken
} from "../lib/api.js";

/* ---------------- 登录态（门户签发的 access token） ---------------- */

const SESSION_KEY = "flyingmouse.session.v2";

function readSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    const parsed = JSON.parse(raw || "null");
    if (parsed && typeof parsed.token === "string" && parsed.token) {
      const user = parsed.user && typeof parsed.user === "object" ? parsed.user : null;
      return { token: parsed.token, user };
    }
  } catch {
    // 读取失败按未登录处理
  }
  return null;
}

function writeSession(session, { remember = true } = {}) {
  try {
    if (session?.token) {
      const payload = JSON.stringify({ token: session.token, user: session.user || null });
      if (remember) {
        localStorage.setItem(SESSION_KEY, payload);
        sessionStorage.removeItem(SESSION_KEY);
      } else {
        sessionStorage.setItem(SESSION_KEY, payload);
        localStorage.removeItem(SESSION_KEY);
      }
    } else {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // 持久化失败不影响本次会话
  }
}

const restoredSession = readSession();
if (restoredSession?.token) setAuthToken(restoredSession.token);

// 与后端 /api/capabilities 的 tools 字段一一对应
const ENGINE_KEYS = ["ffmpeg", "libreoffice", "pandoc", "poppler", "ocr", "pdf", "pdfStructure", "sharp"];

const STAGE_LABELS = {
  uploading: ["上传文件", "Uploading files"],
  preparing: ["准备转换", "Preparing conversion"],
  queued: ["等待转换", "Waiting for conversion"],
  recognizing: ["识别内容", "Recognizing content"],
  converting: ["转换文件", "Converting files"],
  merging: ["合并文件", "Merging files"],
  validating: ["验证输出", "Validating output"],
  receiving: ["接收转换结果", "Receiving conversion result"]
};

const STAGE_UNITS = {
  bytes: ["字节", "bytes"],
  pages: ["页", "pages"],
  files: ["个文件", "files"],
  seconds: ["秒", "seconds"],
  chapters: ["章", "chapters"]
};

const CATEGORY_KEYS = [
  "image", "text", "subtitle", "document", "spreadsheet",
  "presentation", "pdf", "audio", "video", "any", "unknown"
];

const statusLabels = { pending: "statusPending", converting: "statusConverting", success: "statusSuccess", error: "statusError" };

function langIndex() {
  return language.value === "en-US" ? 1 : 0;
}

export function categoryLabel(key) {
  return t(CATEGORY_KEYS.includes(key) ? `category.${key}` : "category.unknown");
}

export function targetFormatLabel(target, fileInfos) {
  if (target === "ico") return language.value === "en-US" ? "ICO (Windows icon)" : "ICO（Windows 图标）";
  if (target === "docx") return language.value === "en-US" ? "Word (DOCX)" : "Word（DOCX）";
  if (target === "xlsx" && fileInfos.length && fileInfos.every((info) => info.category === "pdf")) {
    return language.value === "en-US" ? "Excel (smart table extraction)" : "Excel（智能表格提取）";
  }
  return String(target).toUpperCase();
}

const state = reactive({
  // 页面路由：workspace（转换工作台）| files（我的文件）
  route: "workspace",
  library: {
    items: [],
    total: 0,
    usedBytes: 0,
    retainDays: 30,
    page: 1,
    pageSize: 20,
    totalPages: 1,
    query: "",
    loading: false,
    error: ""
  },
  capabilities: null,
  files: [],
  fileInfos: [],
  batchResults: [],
  isConverting: false,
  selectionVersion: 0,
  folderName: "",
  target: "",
  targets: [],
  recognizing: false,
  converted: null,
  status: { render: () => t("status.ready"), type: "" },
  mouseState: "upload",
  workflowStep: "select",
  preview: { open: false, result: null, kind: null, src: "", text: "", loading: false, error: "", meta: "" },
  options: {
    textEncoding: "auto",
    videoCodec: "h264",
    alphaBackground: "white",
    pdfAction: "",
    password: "",
    splitMode: "page",
    groupSize: "2",
    imagePdfMode: "merge"
  },
  progress: {
    visible: false,
    type: "",
    value: 0,
    label: null,
    detail: null,
    percentText: null,
    run: null
  },
  preferences: readPreferences(),
  toast: { open: false, id: 0, message: "", type: "error" },
  auth: {
    // workspace | login
    view: "workspace",
    user: restoredSession?.user || null,
    token: restoredSession?.token || "",
    remember: true,
    pending: false,
    error: "",
    // 后端是否启用门户登录（/api/auth/config 的结果）
    portal: false,
    portalUrl: "",
    ready: false,
    // 强制登录：门户开启时未登录一律停在登录页（无游客入口）
    bootError: ""
  }
});

const now = ref(0);
let elapsedTimer = null;
let capabilityTimer = null;
let officeTargetsNeedRefresh = false;
const resultUses = new Map();

/* ---------------- 派生状态 ---------------- */

const allSameCategory = (category) => state.files.length > 0
  && state.fileInfos.length === state.files.length
  && state.fileInfos.every((info) => info.category === category);

const isPdfTarget = computed(() => state.target === "pdf");
const allPdf = computed(() => allSameCategory("pdf"));
const allImages = computed(() => allSameCategory("image"));
const hasBlankPages = computed(() => state.files.some((file) => file?.isBlankPage));

const isMergedImagePdf = computed(() => isPdfTarget.value
  && state.files.length > 1
  && allImages.value
  && state.options.imagePdfMode !== "separate");

const isMergedPdf = computed(() => isPdfTarget.value
  && state.options.pdfAction === "merge"
  && state.files.length > 1
  && allPdf.value);

const isSplitPdf = computed(() => isPdfTarget.value
  && !state.options.pdfAction
  && state.files.length === 1
  && allPdf.value);

const canReorderImages = computed(() => isMergedImagePdf.value
  && !state.isConverting
  && !state.batchResults.some((item) => item.status === "success"));

const showTextEncoding = computed(() => state.files.some((file) => usesTextEncoding(file.name, state.target)));
const showVideoCodec = computed(() => ["mp4", "mov", "mkv"].includes(state.target));
const showAlphaBackground = computed(() => ["mp4", "mov", "mkv", "webm"].includes(state.target));
const showPdfAction = computed(() => isPdfTarget.value && allPdf.value);
const showPdfPassword = computed(() => showPdfAction.value && ["encrypt", "decrypt"].includes(state.options.pdfAction));
const showPdfSplitMode = computed(() => showPdfAction.value && !state.options.pdfAction);
const showPdfGroupSize = computed(() => showPdfSplitMode.value && state.options.splitMode === "group");
const showImagePdfMode = computed(() => isPdfTarget.value && state.files.length > 1 && allImages.value);
const showIcoHint = computed(() => state.target === "ico");
const showPdfExcelHint = computed(() => state.target === "xlsx" && allPdf.value);
const canConvert = computed(() => Boolean(state.files.length && state.target && !state.isConverting));

const targetOptions = computed(() => state.targets.map((target) => ({
  value: target,
  label: targetFormatLabel(target, state.fileInfos)
})));

const summary = computed(() => {
  const files = state.files;
  if (!files.length) return { name: "", meta: "" };
  const blankCount = files.filter((file) => file?.isBlankPage).length;
  const totalBytes = files.reduce((sum, file) => sum + (file.size || 0), 0);
  if (blankCount) {
    const imageCount = files.length - blankCount;
    return {
      name: t("blankSummary", { images: imageCount, blanks: blankCount, total: files.length }),
      meta: t("blankMeta", { size: formatSize(totalBytes) })
    };
  }
  if (files.length === 1) {
    return {
      name: files[0].name,
      meta: `${formatSize(files[0].size)} · ${files[0].type || t("unknownMime")}`
    };
  }
  return {
    name: t("filesSelected", { count: files.length }),
    meta: t("batchMeta", { size: formatSize(totalBytes) })
  };
});

const healthText = computed(() => {
  const capabilities = state.capabilities;
  if (!capabilities) return t("health.checking");
  const labels = [categoryLabel("image"), categoryLabel("text"), categoryLabel("pdf")];
  if (capabilities.tools.libreoffice) labels.push("Office/WPS");
  if (capabilities.tools.pandoc) labels.push(language.value === "en-US" ? "Markdown → Word" : "Markdown → Word");
  if (capabilities.tools.ffmpeg) labels.push(categoryLabel("audio"));
  let text = language.value === "en-US"
    ? `${labels.join(", ")} enabled`
    : `${labels.join("、")} 已启用`;
  if (capabilities.toolDetails?.pdfStructure?.profile === "lite") {
    text += language.value === "en-US" ? " · Lite edition" : " · 轻量版";
  }
  return text;
});

const dropHint = computed(() => {
  const capabilities = state.capabilities;
  if (!capabilities) return t("upload.hint");
  const limitations = [];
  const office = capabilities.toolDetails?.libreoffice;
  if (office?.status === "pending") {
    limitations.push(language.value === "en-US"
      ? "Preparing the Office engine; image, text and subtitle conversion is available."
      : "Office 引擎正在准备，图片、文本和字幕转换可以先使用。");
  } else if (!capabilities.tools.libreoffice) {
    limitations.push(office?.messages?.[language.value === "en-US" ? "enUS" : "zhCN"] || t("upload.limited"));
  }
  if (!capabilities.tools.pandoc) limitations.push(t("upload.markdownLimited"));
  return limitations.length ? limitations.join(" ") : t("upload.hint");
});

const pdfExcelHint = computed(() => {
  const structure = state.capabilities?.toolDetails?.pdfStructure;
  const limits = structure?.limits;
  if (structure?.profile === "lite") {
    return language.value === "en-US"
      ? "Lite supports native PDF tables. Advanced scanned-table recognition requires the full edition; text OCR, Word and Markdown remain available."
      : "轻量版支持文字型 PDF 表格；扫描表格结构识别需要完整版。文字 OCR、Word 和 Markdown 转换仍可使用。";
  }
  const unavailable = structure?.enabled === false
    ? (language.value === "en-US" ? "The scanned-table engine is unavailable; repair the installation. " : "扫描表格引擎不可用，请修复安装。")
    : "";
  const range = limits
    ? (language.value === "en-US"
      ? `Structured recognition accepts up to ${limits.maxPages} pages, with up to ${limits.maxBatchPages} pages and ${Math.round(limits.maxTotalPixels / 1e6)} million rendered pixels per batch; larger PDFs are processed in batches.`
      : `结构识别最多 ${limits.maxPages} 页，每批最多 ${limits.maxBatchPages} 页、${Math.round(limits.maxTotalPixels / 1e6)} 百万渲染像素；较大 PDF 自动分批处理。`)
    : "";
  return language.value === "en-US"
    ? `Text-based PDFs use table extraction; scanned PDFs use OCR and table recognition. ${unavailable}${range}`
    : `文字型 PDF 会提取表格；扫描件会进行 OCR 和表格识别。${unavailable}${range}`;
});

const formatGroups = computed(() => {
  const groups = state.capabilities?.groups;
  if (!groups) return [];
  const order = ["image", "text", "subtitle", "document", "spreadsheet", "presentation", "pdf", "audio", "video", "any"];
  return order.filter((key) => groups[key]).map((key) => ({ key, ...groups[key] }));
});

/* ---------------- 引擎与能力指标（首屏 / 指标条用） ---------------- */

const enginesTotal = ENGINE_KEYS.length;

const enginesReady = computed(() => {
  const tools = state.capabilities?.tools;
  if (!tools) return 0;
  return ENGINE_KEYS.filter((key) => Boolean(tools[key])).length;
});

const engineList = computed(() => {
  const tools = state.capabilities?.tools;
  return ENGINE_KEYS.map((key) => ({
    key,
    enabled: Boolean(tools?.[key]),
    pending: !tools
  }));
});

const inputFormatCount = computed(() => {
  const groups = state.capabilities?.groups;
  if (!groups) return 0;
  const set = new Set();
  for (const group of Object.values(groups)) {
    for (const ext of group.inputs || []) if (ext !== "*") set.add(ext);
  }
  return set.size;
});

const targetFormatCount = computed(() => {
  const groups = state.capabilities?.groups;
  if (!groups) return 0;
  const set = new Set();
  for (const group of Object.values(groups)) {
    for (const ext of group.targets || []) set.add(ext);
  }
  return set.size;
});

const uploadLimitText = computed(() => {
  const bytes = state.capabilities?.maxUploadBytes;
  if (!bytes) return "16";
  return String(Math.round(bytes / 1024 ** 3));
});

/* ---------------- 进度 ---------------- */

function display(value) {
  return typeof value === "function" ? value() : (value ?? "");
}

function startElapsedTicker() {
  if (elapsedTimer !== null) return;
  now.value = performance.now();
  elapsedTimer = setInterval(() => { now.value = performance.now(); }, 250);
}

function stopElapsedTicker() {
  if (elapsedTimer !== null) clearInterval(elapsedTimer);
  elapsedTimer = null;
}

function formatDuration(ms) {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const seconds = Math.floor(tenths / 10);
  const pad = (value) => String(value).padStart(2, "0");
  const head = seconds >= 3600 ? `${pad(Math.floor(seconds / 3600))}:` : "";
  return `${head}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}.${tenths % 10}`;
}

const progressView = computed(() => {
  const progress = state.progress;
  const label = progress.label === null ? t("progress.label") : display(progress.label);
  const detail = display(progress.detail);
  const percent = progress.percentText !== null
    ? display(progress.percentText)
    : (progress.value === null ? "" : `${progress.value}%`);
  const run = progress.run;
  let elapsed = "";
  let batch = "";
  if (run) {
    const ended = run.endedAt ?? now.value;
    const duration = formatDuration(ended - run.startedAt);
    elapsed = language.value === "en-US"
      ? `${run.endedAt === null ? t("elapsed") : t("totalDuration")}: ${duration}`
      : `${run.endedAt === null ? t("elapsed") : t("totalDuration")}：${duration}`;
    const finished = state.batchResults.filter((item) => item.status === "success" || item.status === "error").length;
    const failed = state.batchResults.filter((item) => item.status === "error").length;
    batch = t("processedFiles", { done: finished, total: run.totalFiles, failed });
  }
  return {
    visible: progress.visible,
    type: progress.type,
    width: `${progress.value || 0}%`,
    valueNow: progress.value === null ? undefined : progress.value,
    label,
    detail,
    percent,
    elapsed,
    batch,
    ariaText: [percent, detail].filter(Boolean).join(" · ")
  };
});

function setProgress(value, label, type = "", detail = null, percentText = null) {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(100, Math.floor(value))) : null;
  state.progress.visible = true;
  state.progress.type = type;
  state.progress.value = safeValue;
  state.progress.label = label;
  state.progress.detail = detail;
  state.progress.percentText = percentText;
}

function setStageProgress(stage, completed = null, total = null, unit = null) {
  const known = Number.isFinite(completed) && Number.isFinite(total) && total > 0
    && completed >= 0 && completed <= total && Object.hasOwn(STAGE_UNITS, unit);
  const stageComplete = known && completed === total;
  const names = STAGE_LABELS[stage] || STAGE_LABELS.preparing;
  const formatCount = (value) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
  setProgress(
    known ? (completed / total) * 100 : null,
    () => t("progressStage", { stage: names[langIndex()] }),
    "",
    () => {
      if (!known) return t("progressUnknown");
      const measured = `${formatCount(completed)} / ${formatCount(total)} ${STAGE_UNITS[unit][langIndex()]}`;
      return measured + (stageComplete ? t("progressWaiting") : "");
    },
    stageComplete ? () => t("stageComplete") : null
  );
}

function beginProgress(totalFiles) {
  finishProgress();
  state.progress.run = { startedAt: performance.now(), endedAt: null, totalFiles };
  startElapsedTicker();
}

function finishProgress() {
  const run = state.progress.run;
  if (!run) return;
  if (run.endedAt === null) run.endedAt = performance.now();
  stopElapsedTicker();
  now.value = performance.now();
}

function resetProgress() {
  finishProgress();
  state.progress.run = null;
  state.progress.visible = false;
  state.progress.type = "";
  state.progress.value = 0;
  state.progress.label = null;
  state.progress.detail = null;
  state.progress.percentText = null;
}

/* ---------------- 结果释放 ---------------- */

function resultId(result) {
  return /^\/downloads\/([0-9a-f-]{36})$/i.exec(result?.downloadUrl || "")?.[1];
}

function discardResults(results) {
  const ids = [];
  for (const id of new Set(results.map(resultId).filter(Boolean))) {
    const use = resultUses.get(id);
    if (use?.count) use.discarded = true;
    else ids.push(id);
  }
  if (ids.length) releaseResultIds(ids);
}

function retainResults(results) {
  const ids = [...new Set(results.map(resultId).filter(Boolean))];
  for (const id of ids) {
    const use = resultUses.get(id) || { count: 0, discarded: false };
    use.count += 1;
    resultUses.set(id, use);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const discarded = [];
    for (const id of ids) {
      const use = resultUses.get(id);
      if (!use || --use.count > 0) continue;
      resultUses.delete(id);
      if (use.discarded) discarded.push({ downloadUrl: `/downloads/${id}` });
    }
    discardResults(discarded);
  };
}

/* ---------------- 通用 ---------------- */

function setStatus(render, type = "") {
  state.status = { render: typeof render === "function" ? render : () => String(render), type };
}

// 保留状态位供后续可能的状态展示使用（表情包资源已下线）
function setMouseState(name) {
  state.mouseState = name || "idle";
}

function setWorkflowStep(step) {
  state.workflowStep = step;
}

function mouseStateForConversion(targetFormat) {
  if (state.files.length > 1) return "batch";
  if (targetFormat === "txt" && state.fileInfos.some((info) => info.category === "image" || info.category === "pdf")) return "ocr";
  if ((targetFormat === "png" || targetFormat === "jpg") && state.fileInfos.some((info) => info.category === "pdf")) return "pdfPages";
  return "converting";
}

function resetDownload() {
  discardResults([state.converted, ...state.batchResults.map((item) => item.result)].filter(Boolean));
  state.converted = null;
  state.batchResults = [];
  closePreview();
}

function setBatchResult(index, patch) {
  const current = state.batchResults[index] || { status: "pending", detail: "" };
  state.batchResults[index] = { ...current, ...patch };
}

function commonTargets(infos) {
  if (!infos.length) return [];
  const common = new Set(infos[0].targets);
  for (const info of infos.slice(1)) {
    for (const target of [...common]) {
      if (!info.targets.includes(target)) common.delete(target);
    }
  }
  return [...common];
}

async function loadTargets(file) {
  if (file?.isBlankPage) {
    return { extension: "", category: "image", targets: ["pdf"], experimental: false };
  }
  return fetchTargets(extensionOf(file.name));
}

function statusText(item) {
  return t(statusLabels[item?.status] || "statusPending");
}

/* ---------------- 主要动作 ---------------- */

async function fetchCapabilities() {
  clearTimeout(capabilityTimer);
  const wasPreparing = state.capabilities?.toolDetails?.libreoffice?.status === "pending";
  const capabilities = await apiCapabilities();
  state.capabilities = capabilities;
  if (wasPreparing && capabilities.toolDetails?.libreoffice?.status !== "pending") officeTargetsNeedRefresh = true;

  if (capabilities.toolDetails?.libreoffice?.status === "pending") {
    capabilityTimer = setTimeout(() => {
      fetchCapabilities().catch(() => {
        capabilityTimer = setTimeout(() => fetchCapabilities().catch(() => {}), 5000);
      });
    }, 2000);
  } else if (officeTargetsNeedRefresh && state.files.length && !state.isConverting) {
    officeTargetsNeedRefresh = false;
    await refreshTargetsOnly();
  }
}

async function refreshTargetsOnly() {
  const snapshot = [...state.files];
  const infos = await Promise.all(snapshot.map(loadTargets));
  if (state.isConverting || snapshot.length !== state.files.length) return;
  if (snapshot.some((file, index) => state.files[index] !== file)) return;
  state.fileInfos = infos;
  const targets = commonTargets(infos);
  const previous = state.target;
  state.targets = targets;
  if (!targets.includes(previous)) state.target = targets[0] || "";
  syncPdfActionDefault();
}

function syncPdfActionDefault() {
  if (state.target !== "pdf" || !allPdf.value) return;
  if (state.files.length > 1 && !state.options.pdfAction) state.options.pdfAction = "merge";
  if (state.files.length < 2 && state.options.pdfAction === "merge") state.options.pdfAction = "";
}

function resetQueueState() {
  state.files = [];
  state.fileInfos = [];
  state.batchResults = [];
  state.targets = [];
  state.target = "";
  state.folderName = "";
  state.options.textEncoding = "auto";
  state.options.pdfAction = "";
  state.options.imagePdfMode = "merge";
  resetDownload();
  resetProgress();
  setMouseState("upload");
  setWorkflowStep("select");
  setStatus(() => t("status.ready"));
}

function clearFiles() {
  if (state.isConverting) return;
  state.selectionVersion += 1;
  resetQueueState();
}

async function acceptFiles(fileList, { folderName = "" } = {}) {
  if (state.isConverting) return;
  const files = [...fileList].filter((file) => file && file.size >= 0).map((file) => markRaw(file));
  if (!files.length) return;

  const maxBatchBytes = state.capabilities?.limits?.maxBatchBytes || Number.MAX_SAFE_INTEGER;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (!Number.isSafeInteger(totalBytes) || totalBytes > maxBatchBytes) {
    setStatus(() => t("batchTooLarge"), "error");
    setMouseState("error");
    return;
  }

  const selectionVersion = ++state.selectionVersion;
  state.files = files;
  state.fileInfos = [];
  state.batchResults = files.map(() => ({ status: "pending", detail: "" }));
  state.options.textEncoding = "auto";
  const firstRelative = files.find((file) => file.webkitRelativePath);
  const relativeFolder = firstRelative ? firstRelative.webkitRelativePath.split("/")[0] : "";
  state.folderName = relativeFolder && relativeFolder !== firstRelative.webkitRelativePath
    ? relativeFolder
    : folderName;
  resetDownload();
  resetProgress();
  setMouseState(files.length > 1 ? "batch" : "analyzing");
  setWorkflowStep("analyze");
  setStatus(() => (files.length === 1 ? t("analyzingOne") : t("analyzingMany", { count: files.length })));

  try {
    const infos = await Promise.all(files.map(loadTargets));
    if (state.selectionVersion !== selectionVersion || state.isConverting) return;
    state.fileInfos = infos;
    state.options.pdfAction = files.length > 1 && infos.every((info) => info.category === "pdf") ? "merge" : "";

    const targets = commonTargets(infos);
    state.targets = targets;
    if (!targets.length) {
      state.target = "";
      setStatus(() => (files.length === 1 ? t("noTargetOne") : t("noTargetMany")), "error");
      setMouseState("error");
      return;
    }

    state.target = preferredTarget(
      state.preferences,
      files.map((file) => extensionOf(file.name)),
      targets
    ) || targets[0];

    setMouseState(files.length > 1 ? "batch" : "idle");
    const targetText = targets.map((target) => target.toUpperCase()).join(language.value === "en-US" ? ", " : "、");
    if (files.length === 1) {
      setStatus(() => t("detected", { category: categoryLabel(infos[0].category), targets: targetText }));
    } else {
      setStatus(() => t("selectedMany", { count: files.length, targets: targetText }));
    }
    setWorkflowStep("convert");
  } catch (error) {
    if (state.selectionVersion !== selectionVersion || state.isConverting) return;
    setStatus(() => t("detectFailed", { message: error.message }), "error");
    setWorkflowStep("analyze");
    setMouseState("error");
  }
}

function setTarget(value) {
  state.target = value;
  const targetBySource = rememberTarget(
    state.preferences,
    state.files.map((file) => extensionOf(file.name)),
    value
  );
  state.preferences = targetBySource;
  writePreferences(targetBySource);
  if (state.target !== "pdf") state.options.pdfAction = "";
}

function setOption(key, value) {
  state.options[key] = value;
  if (key === "imagePdfMode" && value === "separate" && hasBlankPages.value) {
    state.options.imagePdfMode = "merge";
    setStatus(() => t("blankSwitched"));
  }
}

function moveFile(index, direction) {
  if (!canReorderImages.value) return;
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= state.files.length) return;
  const swap = (array) => {
    const copy = [...array];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    return copy;
  };
  state.files = swap(state.files);
  state.fileInfos = swap(state.fileInfos);
  state.batchResults = swap(state.batchResults);
}

function insertBlankPage(index) {
  if (!canReorderImages.value) return;
  const at = Math.min(index + 1, state.files.length);
  const files = [...state.files];
  const infos = [...state.fileInfos];
  const results = [...state.batchResults];
  files.splice(at, 0, { isBlankPage: true, name: "", size: 0 });
  infos.splice(at, 0, { extension: "", category: "image", targets: ["pdf"], experimental: false });
  results.splice(at, 0, { status: "pending", detail: "" });
  state.files = files;
  state.fileInfos = infos;
  state.batchResults = results;
  refreshQueueSummary();
}

function removeBlankPage(index) {
  if (!canReorderImages.value) return;
  if (!state.files[index]?.isBlankPage) return;
  state.files = state.files.filter((_, i) => i !== index);
  state.fileInfos = state.fileInfos.filter((_, i) => i !== index);
  state.batchResults = state.batchResults.filter((_, i) => i !== index);
  refreshQueueSummary();
}

function refreshQueueSummary() {
  const blankCount = state.files.filter((file) => file?.isBlankPage).length;
  const imageCount = state.files.length - blankCount;
  state.targets = commonTargets(state.fileInfos);
  if (!state.targets.includes(state.target)) state.target = state.targets[0] || "";
  if (blankCount) {
    setStatus(() => t("blankStatus", { images: imageCount, blanks: blankCount, total: state.files.length }));
  } else {
    const targetText = state.targets.map((target) => target.toUpperCase()).join(language.value === "en-US" ? ", " : "、");
    setStatus(() => t("imagesSelected", { count: imageCount, targets: targetText }));
  }
}

/* ---------------- 转换 ---------------- */

function setBusy(busy) {
  state.isConverting = busy;
}

async function convertCurrent() {
  if (!state.files.length || !state.target || state.isConverting) return;

  if (hasBlankPages.value && !isMergedImagePdf.value) {
    setStatus(() => t("blankOnlyMerge"), "error");
    return;
  }

  const targetFormat = state.target;
  const files = [...state.files];
  const options = { ...state.options, isPdf: allPdf.value };
  state.selectionVersion += 1;

  try {
    setBusy(true);
    beginProgress(files.length);
    resetDownload();
    state.batchResults = files.map(() => ({ status: "pending", detail: "" }));
    setMouseState(mouseStateForConversion(targetFormat));
    setStageProgress("preparing");
    setWorkflowStep("convert");
    setStatus(() => (files.length === 1 ? t("convertingOne") : t("convertingMany", { count: files.length })));

    if (isMergedImagePdf.value) {
      await convertMergedImages(files, state.folderName);
      return;
    }
    if (isMergedPdf.value) {
      await convertMergedPdfs(files);
      return;
    }
    if (isSplitPdf.value) setStatus(() => t("splitting"));

    let successCount = 0;
    let failCount = 0;
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      setBatchResult(index, { status: "converting", detail: t("convertingTo", { format: targetFormat.toUpperCase() }) });
      setStageProgress("preparing");
      const startedAt = performance.now();
      try {
        const result = await convertOneFile(file, targetFormat, options);
        successCount += 1;
        let detail = result.fileName;
        const warnings = localizedWarnings(result);
        if (warnings.length) detail += ` — ${warnings.join("；")}`;
        setBatchResult(index, { status: "success", detail, result, elapsedMs: performance.now() - startedAt });
      } catch (error) {
        failCount += 1;
        setBatchResult(index, {
          status: "error",
          detail: error.message || (language.value === "en-US" ? "Unknown error" : "未知错误"),
          elapsedMs: performance.now() - startedAt
        });
      }
    }

    const done = successCount + failCount;
    setProgress(
      files.length === 1 && failCount ? null : 100,
      () => (failCount ? t("convertPartial", { done, total: files.length, failed: failCount }) : t("convertDone")),
      failCount ? "error" : "success"
    );

    const successful = state.batchResults.filter((item) => item.status === "success" && item.result);
    state.converted = successful.length === 1 ? successful[0].result : null;
    setMouseState(failCount ? "error" : "success");
    if (successful.length) setWorkflowStep("save");
    setStatus(
      () => (failCount
        ? t("batchDonePartial", { ok: successCount, failed: failCount })
        : t("batchDone", { ok: successCount })),
      failCount ? (successCount ? "" : "error") : "success"
    );
  } finally {
    try {
      finishProgress();
    } finally {
      setBusy(false);
    }
  }
}

async function convertOneFile(file, targetFormat, options) {
  const form = new FormData();
  form.append("file", file);
  form.append("targetFormat", targetFormat);
  if (usesTextEncoding(file.name, targetFormat)) form.append("textEncoding", options.textEncoding || "auto");
  if (["mp4", "mov", "mkv"].includes(targetFormat)) form.append("videoCodec", options.videoCodec);
  if (["mp4", "mov", "mkv", "webm"].includes(targetFormat)) form.append("alphaBackground", options.alphaBackground);
  if (targetFormat === "pdf" && options.isPdf) {
    form.append("pdfAction", options.pdfAction || "");
    if (options.password) form.append("password", options.password);
    if (options.splitMode) form.append("splitMode", options.splitMode);
    if (options.groupSize) form.append("groupSize", options.groupSize);
  }
  return postWithProgress("/api/convert", form, {
    onStart: () => setStageProgress("uploading"),
    onSnapshot: (snapshot) => {
      if (snapshot.status === "running" && Object.hasOwn(STAGE_LABELS, snapshot.stage)) {
        setStageProgress(snapshot.stage, snapshot.completed, snapshot.total, snapshot.unit);
      } else if (snapshot.status === "succeeded" || snapshot.status === "failed") {
        setStageProgress("receiving");
      }
    }
  });
}

async function convertMergedImages(files, folderName) {
  files.forEach((_, index) => setBatchResult(index, { status: "converting", detail: t("merging") }));
  setStageProgress("preparing");
  try {
    const result = await submitMergedImages(files, folderName);
    state.batchResults = files.map((_, index) => ({
      status: "success",
      detail: index === 0 ? result.fileName : t("mergeDetail", { name: result.fileName }),
      result: index === 0 ? result : null
    }));
    state.converted = result;
    setProgress(100, () => t("mergeDone"), "success");
    setStatus(() => t("imagesMerged", { name: result.fileName }), "success");
    setMouseState("success");
    setWorkflowStep("save");
  } catch (error) {
    state.batchResults = files.map(() => ({ status: "error", detail: error.message || t("mergeFailed") }));
    setProgress(null, () => t("mergeFailed"), "error");
    setStatus(() => t("mergeFailedDetail", { message: error.message || "unknown" }), "error");
    setMouseState("error");
  } finally {
    setBusy(false);
  }
}

function submitMergedImages(files, folderName) {
  const form = new FormData();
  const blankAfter = [];
  let realCount = 0;
  for (const file of files) {
    if (file?.isBlankPage) {
      blankAfter.push(realCount);
      continue;
    }
    form.append("files", file);
    realCount += 1;
  }
  if (folderName) form.append("folderName", folderName);
  if (blankAfter.length) form.append("blanks", blankAfter.join(","));
  return postWithProgress("/api/convert-images-to-pdf", form, {
    onStart: () => setStageProgress("uploading"),
    onSnapshot: (snapshot) => {
      if (snapshot.status === "running" && Object.hasOwn(STAGE_LABELS, snapshot.stage)) {
        setStageProgress(snapshot.stage, snapshot.completed, snapshot.total, snapshot.unit);
      }
    }
  });
}

async function convertMergedPdfs(files) {
  files.forEach((_, index) => setBatchResult(index, { status: "converting", detail: t("merging") }));
  setStageProgress("preparing");
  try {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    const result = await postWithProgress("/api/merge-pdfs", form, {
      onStart: () => setStageProgress("uploading"),
      onSnapshot: (snapshot) => {
        if (snapshot.status === "running" && Object.hasOwn(STAGE_LABELS, snapshot.stage)) {
          setStageProgress(snapshot.stage, snapshot.completed, snapshot.total, snapshot.unit);
        }
      }
    });
    state.batchResults = files.map((_, index) => ({
      status: "success",
      detail: index === 0 ? result.fileName : t("mergeDetail", { name: result.fileName }),
      result: index === 0 ? result : null
    }));
    state.converted = result;
    setProgress(100, () => t("mergeDone"), "success");
    setStatus(() => t("pdfsMerged", { name: result.fileName }), "success");
    setMouseState("success");
    setWorkflowStep("save");
  } catch (error) {
    state.batchResults = files.map(() => ({ status: "error", detail: error.message || t("mergeFailed") }));
    setProgress(null, () => t("mergeFailed"), "error");
    setStatus(() => t("mergeFailedDetail", { message: error.message || "unknown" }), "error");
    setMouseState("error");
  } finally {
    setBusy(false);
  }
}

/* ---------------- 保存 / 预览 ---------------- */

function downloadAnchor(result) {
  const link = document.createElement("a");
  link.href = withToken(result.downloadUrl);
  link.download = result.fileName;
  link.click();
}

function saveResult(result) {
  if (!result) return;
  retainResults([result]);
  downloadAnchor(result);
}

function saveAllResults() {
  const results = state.batchResults
    .filter((item) => item.status === "success" && item.result)
    .map((item) => item.result);
  if (!results.length) return;
  retainResults(results);
  for (const result of results) downloadAnchor(result);
}

const PREVIEW_KINDS = ["image", "pdf", "audio", "video", "text"];

// 预览用的 object URL 需要显式释放，否则 blob 会一直占着内存。
let previewObjectUrl = "";

function releasePreviewObjectUrl() {
  if (!previewObjectUrl) return;
  try { URL.revokeObjectURL(previewObjectUrl); } catch { /* 忽略 */ }
  previewObjectUrl = "";
}

async function openPreview(result) {
  if (!result) return;
  releasePreviewObjectUrl();

  const kind = PREVIEW_KINDS.includes(result.previewKind) ? result.previewKind : null;
  state.preview = {
    open: true,
    result,
    kind,
    src: "",
    text: "",
    loading: Boolean(kind),
    error: "",
    meta: `${result.mimeType || "application/octet-stream"} · ${formatSize(result.previewSize || 0)}`
  };
  document.body.classList.add("preview-open");
  if (!kind) {
    state.preview.loading = false;
    return;
  }

  // 文本：直接取字符串，限制 2 MB
  if (kind === "text") {
    if ((result.previewSize || 0) > 2 * 1024 * 1024) {
      state.preview.kind = null;
      state.preview.loading = false;
      state.preview.error = t("preview.tooLarge");
      return;
    }
    try {
      const text = await fetchPreviewText(result.previewUrl);
      if (!state.preview.open || state.preview.result !== result) return;
      state.preview.text = text;
    } catch (error) {
      if (!state.preview.open || state.preview.result !== result) return;
      state.preview.error = t("preview.failed", { message: error.message || "unknown" });
    } finally {
      if (state.preview.result === result) state.preview.loading = false;
    }
    return;
  }

  // 图片 / PDF / 音视频：带 Bearer 取回二进制，再转成 object URL 给 <img>/<iframe>/<audio>/<video>
  try {
    const blob = await fetchPreviewBlob(result.previewUrl);
    if (!state.preview.open || state.preview.result !== result) return;
    const objectUrl = URL.createObjectURL(blob);
    previewObjectUrl = objectUrl;
    state.preview.src = objectUrl;
  } catch (error) {
    if (!state.preview.open || state.preview.result !== result) return;
    state.preview.error = t("preview.failed", { message: error.message || "unknown" });
  } finally {
    if (state.preview.result === result) state.preview.loading = false;
  }
}

function closePreview() {
  if (!state.preview.open) return;
  releasePreviewObjectUrl();
  state.preview = { open: false, result: null, kind: null, src: "", text: "", loading: false, error: "", meta: "" };
  document.body.classList.remove("preview-open");
}

/* ---------------- 轻提示（toast） ---------------- */

const toastTimer = { handle: null, seq: 0 };

function showToast(message, type = "error", { duration = 3800 } = {}) {
  const text = String(message || "").trim();
  if (!text) return;
  toastTimer.seq += 1;
  state.toast = { open: true, id: toastTimer.seq, message: text, type };
  if (toastTimer.handle) clearTimeout(toastTimer.handle);
  toastTimer.handle = setTimeout(() => {
    state.toast = { ...state.toast, open: false };
  }, duration);
}

function dismissToast() {
  if (toastTimer.handle) clearTimeout(toastTimer.handle);
  toastTimer.handle = null;
  state.toast = { ...state.toast, open: false };
}

/* ---------------- 登录（由后端转发门户，前端只处理令牌） ---------------- */

function openLogin(message = "") {
  state.auth.view = "login";
  if (message) state.auth.error = message;
}

function closeLogin() {
  // 强制登录：门户启用且未登录时，任何入口都不允许回到工作台（后端会 401）
  if (state.auth.portal && !state.auth.user) return;
  state.auth.view = "workspace";
  state.auth.error = "";
}

async function refreshCapabilities() {
  try {
    await fetchCapabilities();
  } catch (error) {
    setStatus(() => error.message || t("capabilityFailed"), "error");
    showToast(error.message || t("capabilityFailed"), "error");
  }
}

async function submitLogin(username, password, { remember = true } = {}) {
  if (state.auth.pending) return null;
  state.auth.pending = true;
  state.auth.error = "";
  try {
    const result = await loginRequest(username, password);
    const token = result.access_token;
    setAuthToken(token);

    let user = result.user || null;
    if (!user || !user.username) {
      try {
        const me = await fetchMe();
        if (me?.user) user = me.user;
      } catch {
        // 拿不到身份不影响登录本身
      }
    }
    if (!user || !user.username) user = { username: String(username || "").trim() };

    state.auth.token = token;
    state.auth.user = user;
    state.auth.remember = remember;
    writeSession({ token, user }, { remember });
    state.auth.view = "workspace";
    setStatus(() => t("login.success"), "success");
    await refreshCapabilities();
    return user;
  } catch (error) {
    state.auth.error = error?.message || t("login.errorDefault");
    showToast(state.auth.error, "error");
    return null;
  } finally {
    state.auth.pending = false;
  }
}

/** 任何接口返回 401 时调用：清空本地令牌并回到登录页。 */
function handleUnauthorized() {
  state.auth.token = "";
  state.auth.user = null;
  writeSession(null);
  if (state.auth.portal) {
    state.auth.view = "login";
    state.auth.error = t("login.expired");
    showToast(t("login.expired"), "error");
  }
}

async function signOut() {
  await logoutRequest();
  state.auth.token = "";
  state.auth.user = null;
  state.auth.error = "";
  writeSession(null);
  state.auth.view = state.auth.portal ? "login" : "workspace";
  setStatus(() => t("status.ready"));
}

/* ---------------- 语言 / 主题 ---------------- */

function setLanguage(value) {
  applyLanguage(value, { persist: true });
  try {
    localStorage.removeItem("flyingmouse.language.v1.legacy");
  } catch {
    // noop
  }
}

function setThemePreference(value) {
  return setTheme(value);
}

/* ---------------- 初始化 ---------------- */

let initialized = false;

async function initialize() {
  if (initialized) return;
  initialized = true;
  initTheme();
  document.documentElement.lang = language.value;
  setMouseState("upload");
  setWorkflowStep("select");
  setUnauthorizedHandler(handleUnauthorized);

  // 1) 后端是否启用门户登录
  //    失败时「失败关闭」：宁可停在登录页并提示，也不放行进未登录的工作台。
  try {
    const config = await fetchAuthConfig();
    state.auth.portal = Boolean(config.portal);
    state.auth.portalUrl = config.portalUrl || "";
  } catch {
    state.auth.portal = true;
    state.auth.bootError = t("login.backendUnavailable");
    showToast(state.auth.bootError, "error", { duration: 5000 });
  }

  // 通过 ?token= 进入（共享令牌）时，令牌只在 api 层，补进会话以便识别身份
  if (!state.auth.token && hasBootstrapToken()) {
    state.auth.token = getAuthToken();
  }

  // 门户关闭时：本地保存的门户令牌已无意义（共享令牌 ?token= 除外）
  if (!state.auth.portal && state.auth.token && !hasBootstrapToken()) {
    setAuthToken("");
    state.auth.token = "";
    state.auth.user = null;
    writeSession(null);
  }

  // 2) 有本地令牌则校验一次（失效就清掉）
  if (state.auth.token) {
    try {
      const me = await fetchMe();
      if (me?.user) {
        state.auth.user = me.user;
      } else if (me?.sharedToken) {
        // 通过 ?token= 共享令牌进入：没有门户身份，但凭据有效
        state.auth.user = { username: t("auth.sharedToken") };
      }
    } catch {
      setAuthToken("");
      state.auth.token = "";
      state.auth.user = null;
      writeSession(null);
    }
  }

  state.auth.ready = true;

  // 3) 门户启用且未登录 → 强制停在登录页（不渲染工作台）
  if (state.auth.portal && !state.auth.user) {
    state.auth.view = "login";
    if (state.auth.bootError) state.auth.error = state.auth.bootError;
    return;
  }

  try {
    await fetchCapabilities();
  } catch (error) {
    setMouseState("error");
    setStatus(() => error.message, "error");
    showToast(error.message || t("capabilityFailed"), "error");
  }

  window.addEventListener("hashchange", syncRouteFromHash);
  syncRouteFromHash();
}

/* ---------------- 转换文件列表 ---------------- */

let libraryQueryTimer = null;

/**
 * 加载一页转换文件。
 * @param {{ page?: number, query?: string }} [options]
 */
async function loadLibrary({ page = state.library.page, query = state.library.query } = {}) {
  state.library.loading = true;
  state.library.error = "";
  try {
    const data = await fetchFiles({
      page,
      pageSize: state.library.pageSize,
      q: String(query || "").trim()
    });
    state.library.items = Array.isArray(data?.items) ? data.items : [];
    state.library.total = Number(data?.total) || 0;
    state.library.usedBytes = Number(data?.usedBytes) || 0;
    state.library.retainDays = Number(data?.retainDays) || 30;
    state.library.page = Number(data?.page) || page;
    state.library.totalPages = Number(data?.totalPages) || 1;
    state.library.pageSize = Number(data?.pageSize) || state.library.pageSize;
    state.library.query = data?.query ?? String(query || "");
  } catch (error) {
    state.library.error = error?.message || t("files.errorDefault");
    state.library.items = [];
  } finally {
    state.library.loading = false;
  }
}

/** 搜索框输入：防抖 300ms 后从第一页重新查。 */
function setLibraryQuery(value) {
  state.library.query = value;
  if (libraryQueryTimer) clearTimeout(libraryQueryTimer);
  libraryQueryTimer = setTimeout(() => {
    libraryQueryTimer = null;
    void loadLibrary({ page: 1, query: value });
  }, 300);
}

function goLibraryPage(page) {
  const target = Math.min(Math.max(Number(page) || 1, 1), state.library.totalPages);
  if (target === state.library.page || state.library.loading) return;
  void loadLibrary({ page: target });
}

function openLibrary() {
  if (state.auth.portal && !state.auth.user) {
    openLogin(t("login.required"));
    return;
  }
  state.route = "files";
  if (window.location.hash !== "#/files") window.location.hash = "#/files";
  void loadLibrary({ page: 1 });
}

function closeLibrary() {
  state.route = "workspace";
  if (window.location.hash && window.location.hash !== "#/") window.location.hash = "#/";
}

async function removeLibraryFile(id) {
  await deleteFile(id);
  showToast(t("files.deleted"), "success");
  // 删掉当前页最后一条时回退一页，避免停在空页
  const remaining = state.library.items.length - 1;
  const page = remaining <= 0 && state.library.page > 1 ? state.library.page - 1 : state.library.page;
  await loadLibrary({ page });
}

/** 地址栏 hash 与页面同步：#/files 看文件，其余回工作台。 */
function syncRouteFromHash() {
  if (window.location.hash !== "#/files") {
    state.route = "workspace";
    return;
  }
  if (state.auth.portal && !state.auth.user) return;
  state.route = "files";
  void loadLibrary({ page: 1 });
}

watch(() => state.target, () => {
  if (state.target !== "pdf") state.options.pdfAction = "";
  else syncPdfActionDefault();
});

watch(() => state.options.pdfAction, (value) => {
  if (value === "merge" && state.files.length < 2) state.options.pdfAction = "";
});

export function useApp() {
  return {
    state,
    language,
    themePreference,
    // 派生
    targetOptions,
    summary,
    healthText,
    dropHint,
    pdfExcelHint,
    formatGroups,
    engineList,
    enginesReady,
    enginesTotal,
    inputFormatCount,
    targetFormatCount,
    uploadLimitText,
    progressView,
    canConvert,
    canReorderImages,
    showTextEncoding,
    showVideoCodec,
    showAlphaBackground,
    showPdfAction,
    showPdfPassword,
    showPdfSplitMode,
    showPdfGroupSize,
    showImagePdfMode,
    showIcoHint,
    showPdfExcelHint,
    hasBlankPages,
    isMergedImagePdf,
    // 工具
    t,
    categoryLabel: (key) => categoryLabel(key),
    statusText,
    // 动作
    initialize,
    refreshCapabilities,
    openLogin,
    closeLogin,
    openLibrary,
    closeLibrary,
    loadLibrary,
    setLibraryQuery,
    goLibraryPage,
    removeLibraryFile,
    submitLogin,
    signOut,
    acceptFiles,
    clearFiles,
    setTarget,
    setOption,
    moveFile,
    insertBlankPage,
    removeBlankPage,
    convertCurrent,
    saveResult,
    saveAllResults,
    openPreview,
    closePreview,
    setLanguage,
    setThemePreference,
    showToast,
    dismissToast
  };
}
