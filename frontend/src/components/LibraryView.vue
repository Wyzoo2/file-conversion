<script setup>
import { computed, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { Delete, Download, Search, View } from "@element-plus/icons-vue";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import en from "element-plus/es/locale/lang/en";
import { useApp } from "../stores/app.js";
import { withToken } from "../lib/api.js";
import { formatSize } from "../lib/format.js";

const app = useApp();
const { state, t, language } = app;

const library = computed(() => state.library);
const searchInput = ref(library.value.query);
const preview = ref({
  open: false,
  item: null,
  kind: "none",
  src: "",
  inlineUrl: "",
  text: "",
  loading: false,
  mediaReady: false,
  pdfFallback: false,
  pages: 1,
  error: ""
});

/* 自定义懒加载：IntersectionObserver 设置 src。
   不用原生 loading="lazy"，因为 Edge/Chromium 会把懒加载图片换成占位符并推迟 load 事件，
   控制台会出现 "[Intervention] Images loaded lazily..." 且我们的 loading 态会误判。 */
let pageObserver = null;

function getPageObserver() {
  if (pageObserver || typeof IntersectionObserver !== "function") return pageObserver;
  pageObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      if (el.dataset.src && el.src !== el.dataset.src) el.src = el.dataset.src;
      pageObserver.unobserve(el);
    }
  }, { rootMargin: "300px 0px" });
  return pageObserver;
}

const vLazyPage = {
  mounted(el, binding) {
    const { src, eager } = binding.value || {};
    if (eager) {
      el.src = src;
      return;
    }
    el.dataset.src = src;
    const observer = getPageObserver();
    if (observer) observer.observe(el);
    else el.src = src;
  },
  updated(el, binding) {
    const { src, eager } = binding.value || {};
    if (eager) {
      if (el.src !== src) el.src = src;
      return;
    }
    el.dataset.src = src;
    const observer = getPageObserver();
    if (observer) observer.observe(el);
    else el.src = src;
  },
  unmounted(el) {
    pageObserver?.unobserve(el);
  }
};

const elLocale = computed(() => (language.value === "en-US" ? en : zhCn));
const hasQuery = computed(() => Boolean(library.value.query));
const showSpinner = computed(() => preview.value.loading
  || (preview.value.kind !== "none" && !preview.value.mediaReady && !preview.value.error));

/* ---------- 类型 ---------- */

const IMAGE_EXT = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico", "tif", "tiff"];
const TEXT_EXT = ["txt", "md", "markdown", "csv", "json", "xml", "yaml", "yml", "log", "html", "htm"];

function previewKind(item) {
  const mime = String(item.mime_type || "");
  const ext = String(item.ext || "").toLowerCase();
  if (mime.startsWith("image/") || IMAGE_EXT.includes(ext)) return "image";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("text/") || TEXT_EXT.includes(ext)) return "text";
  return "none";
}

function badgeKind(item) {
  const ext = String(item.ext || "").toLowerCase();
  if (ext === "pdf") return "pdf";
  if (["doc", "docx", "odt", "rtf", "wps"].includes(ext)) return "doc";
  if (["xls", "xlsx", "xlsm", "ods", "csv", "tsv"].includes(ext)) return "sheet";
  if (["ppt", "pptx", "odp"].includes(ext)) return "slide";
  if (IMAGE_EXT.includes(ext)) return "image";
  if (["mp4", "mov", "mkv", "webm", "avi"].includes(ext)) return "video";
  if (["mp3", "wav", "flac", "aac", "m4a", "ogg"].includes(ext)) return "audio";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "archive";
  if (TEXT_EXT.includes(ext)) return "text";
  return "file";
}

/* ---------- 预览 ---------- */

async function openPreview(item) {
  const kind = previewKind(item);
  // 预览必须走 inline，否则浏览器拿到 attachment 只会下载
  const inlineUrl = withToken(`/api/files/${encodeURIComponent(item.id)}/download?disposition=inline`);
  const imageUrl = withToken(`/api/files/${encodeURIComponent(item.id)}/preview`);
  const url = kind === "pdf" ? imageUrl : inlineUrl;
  preview.value = {
    open: true,
    item,
    kind,
    src: url,
    inlineUrl,
    text: "",
    loading: kind === "text",
    mediaReady: kind === "none",
    error: ""
  };

  // 媒体加载事件不一定可靠（例如 PDF 被拦截），3 秒后收起 spinner
  if (kind !== "text" && kind !== "none") {
    setTimeout(() => { preview.value.mediaReady = true; }, 3000);
  }

  if (kind === "pdf") {
    try {
      const response = await fetch(withToken(`/api/files/${encodeURIComponent(item.id)}/preview/meta`));
      if (!response.ok) throw new Error(String(response.status));
      const meta = await response.json();
      if (meta?.kind === "too-large") {
        preview.value.error = t("files.previewTooLarge");
        preview.value.mediaReady = true;
        return;
      }
      preview.value.pages = Math.max(Number(meta?.pages) || 1, 1);
    } catch {
      // 取不到页数就退回浏览器内置 PDF 阅读器
      preview.value.pdfFallback = true;
    }
  }

  if (kind === "text") {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      preview.value.text = (await response.text()).slice(0, 20000);
      preview.value.mediaReady = true;
    } catch {
      preview.value.error = t("files.previewFailed");
    } finally {
      preview.value.loading = false;
    }
  }
}

function markMediaReady() {
  preview.value.mediaReady = true;
}

/** 页面图片加载完成：去掉占位比例，恢复真实宽高比。 */
function onPageLoaded(event) {
  const el = event?.target;
  if (el) el.dataset.loaded = "1";
  markMediaReady();
}

function fallbackPdf() {
  preview.value.pdfFallback = true;
  preview.value.mediaReady = false;
}

function markMediaError() {
  preview.value.error = t("files.previewFailed");
  preview.value.mediaReady = true;
}

function closePreview() {
  preview.value = { open: false, item: null, kind: "none", src: "", inlineUrl: "", text: "", loading: false, mediaReady: false, pdfFallback: false, pages: 1, error: "" };
}

function pageUrl(page) {
  const id = preview.value.item?.id;
  if (!id) return "";
  return withToken(`/api/files/${encodeURIComponent(id)}/preview?page=${page}`);
}

function previewMeta() {
  const item = preview.value.item;
  if (!item) return "";
  const size = `${formatSize(item.sizeBytes)} · ${formatDate(item.created_at)}`;
  if (preview.value.kind === "pdf" && !preview.value.pdfFallback) {
    return `${size} · ${t("files.pages", { pages: preview.value.pages })}`;
  }
  return size;
}

/* ---------- 操作 ---------- */

function download(item) {
  window.open(withToken(`/api/files/${encodeURIComponent(item.id)}/download`), "_blank", "noopener");
}

async function confirmRemove(item) {
  try {
    await ElMessageBox.confirm(
      t("files.deleteBody", { name: item.name }),
      t("files.deleteTitle"),
      {
        type: "warning",
        confirmButtonText: t("files.delete"),
        cancelButtonText: t("files.cancel"),
        confirmButtonClass: "el-button--danger",
        closeOnClickModal: false
      }
    );
  } catch {
    return;
  }
  try {
    await app.removeLibraryFile(item.id);
    ElMessage.success(t("files.deleted"));
  } catch (error) {
    ElMessage.error(error?.message || t("files.errorDefault"));
  }
}

/* ---------- 其他 ---------- */

function onSearch() {
  app.setLibraryQuery(searchInput.value);
}

function clearSearch() {
  searchInput.value = "";
  app.setLibraryQuery("");
}

function goPage(page) {
  if (library.value.loading) return;
  app.goLibraryPage(page);
}

function extLabel(item) {
  return String(item.ext || item.target_ext || "file").toUpperCase().slice(0, 4);
}

function showSource(item) {
  const source = String(item.source_name || "").trim();
  if (!source || source === item.name) return "";
  return source;
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
</script>

<template>
  <el-config-provider :locale="elLocale">
    <main class="wrap sec library-page">
      <header class="library-head">
        <div class="library-title">
          <div class="library-back-row">
            <button class="library-back" type="button" @click="app.closeLibrary()">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
              <span>{{ t("files.back") }}</span>
            </button>
          </div>
          <p class="kicker">{{ t("files.kicker") }}</p>
          <h1>{{ t("files.title") }}</h1>
          <p class="library-sub">{{ t("files.sub", { days: library.retainDays }) }}</p>
        </div>
      </header>

      <div class="library-panel">
        <div class="library-toolbar">
          <el-input
            v-model="searchInput"
            class="library-search"
            :placeholder="t('files.searchPlaceholder')"
            :prefix-icon="Search"
            clearable
            @input="onSearch"
            @clear="clearSearch"
          />
        </div>

        <div v-loading="library.loading" :element-loading-text="t('files.loading')" class="library-table-wrap">
          <el-alert
            v-if="library.error"
            class="library-alert"
            type="error"
            :title="library.error"
            :closable="false"
            show-icon
          >
            <template #default>
              <el-button size="small" @click="app.loadLibrary({ page: library.page })">{{ t("files.retry") }}</el-button>
            </template>
          </el-alert>

          <el-table
            v-else
            :data="library.items"
            row-key="id"
            size="default"
            class="library-table"
            :empty-text="hasQuery ? t('files.noMatch') : t('files.empty')"
            @row-dblclick="openPreview"
          >
            <el-table-column prop="name" :label="t('files.colName')" min-width="260">
              <template #default="{ row }">
                <div class="name-cell">
                  <span class="file-badge" :data-kind="badgeKind(row)">{{ extLabel(row) }}</span>
                  <div class="name-text">
                    <span class="file-name" :title="row.name">{{ row.name }}</span>
                    <small v-if="showSource(row)" class="file-source">{{ t("files.from", { name: showSource(row) }) }}</small>
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('files.colType')" width="110">
              <template #default="{ row }">{{ t(`files.kind.${row.kind}`) }}</template>
            </el-table-column>

            <el-table-column :label="t('files.colSize')" width="100" align="right">
              <template #default="{ row }"><span class="num">{{ formatSize(row.sizeBytes) }}</span></template>
            </el-table-column>

            <el-table-column :label="t('files.colTime')" width="160">
              <template #default="{ row }"><span class="muted">{{ formatDate(row.created_at) }}</span></template>
            </el-table-column>

            <el-table-column :label="t('files.colLeft')" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="row.daysLeft <= 3 ? 'warning' : 'success'" effect="light" round>
                  {{ t("files.daysLeft", { days: row.daysLeft }) }}
                </el-tag>
              </template>
            </el-table-column>

            <el-table-column :label="t('files.colActions')" width="132" align="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-tooltip :content="t('files.preview')" placement="top" :show-after="300">
                    <el-button circle :icon="View" size="small" :aria-label="t('files.preview')" @click="openPreview(row)" />
                  </el-tooltip>
                  <el-tooltip :content="t('files.download')" placement="top" :show-after="300">
                    <el-button circle :icon="Download" size="small" :aria-label="t('files.download')" @click="download(row)" />
                  </el-tooltip>
                  <el-tooltip :content="t('files.delete')" placement="top" :show-after="300">
                    <el-button circle type="danger" plain :icon="Delete" size="small" :aria-label="t('files.delete')" @click="confirmRemove(row)" />
                  </el-tooltip>
                </div>
              </template>
            </el-table-column>
          </el-table>

          <div v-if="!library.loading && !library.error && !library.items.length" class="library-empty-extra">
            <el-button v-if="hasQuery" size="small" @click="clearSearch()">{{ t("files.searchClear") }}</el-button>
            <el-button v-else type="primary" size="small" @click="app.closeLibrary()">{{ t("files.goConvert") }}</el-button>
          </div>
        </div>

        <div class="library-table-foot">
          <span class="table-count">
            {{ t("files.range", {
              from: library.total ? (library.page - 1) * library.pageSize + 1 : 0,
              to: Math.min(library.page * library.pageSize, library.total),
              total: library.total
            }) }}
          </span>
          <el-pagination
            v-if="library.totalPages > 1"
            background
            layout="prev, pager, next"
            :current-page="library.page"
            :page-size="library.pageSize"
            :total="library.total"
            :pager-count="5"
            :disabled="library.loading"
            @current-change="goPage"
          />
        </div>
      </div>

      <el-dialog
        v-model="preview.open"
        width="min(920px, 94vw)"
        top="6vh"
        destroy-on-close
        class="preview-dialog"
        @closed="closePreview"
      >
        <template #header>
          <div class="preview-head">
            <span class="file-badge" :data-kind="badgeKind(preview.item || {})">{{ extLabel(preview.item || {}) }}</span>
            <div class="preview-title">
              <b :title="preview.item?.name">{{ preview.item?.name }}</b>
              <small>{{ previewMeta() }}</small>
            </div>
          </div>
        </template>

        <div class="preview-body">
          <img
            v-if="preview.kind === 'image'"
            :src="preview.src"
            :alt="preview.item?.name"
            class="preview-media"
            @load="markMediaReady"
            @error="markMediaError"
          >
          <div v-else-if="preview.kind === 'pdf' && !preview.pdfFallback" class="preview-pages">
            <img
              v-for="page in preview.pages"
              :key="page"
              v-lazy-page="{ src: pageUrl(page), eager: page === 1 }"
              :alt="`${preview.item?.name} - ${page}`"
              class="preview-page"
              @load="onPageLoaded"
              @error="fallbackPdf"
            >
          </div>
          <iframe
            v-else-if="preview.kind === 'pdf'"
            :src="preview.inlineUrl"
            class="preview-frame"
            :title="preview.item?.name"
            @load="markMediaReady"
          ></iframe>
          <video
            v-else-if="preview.kind === 'video'"
            :src="preview.src"
            controls
            class="preview-media"
            @loadeddata="markMediaReady"
            @error="markMediaError"
          ></video>
          <audio
            v-else-if="preview.kind === 'audio'"
            :src="preview.src"
            controls
            class="preview-audio"
            @loadeddata="markMediaReady"
            @error="markMediaError"
          ></audio>
          <pre v-else-if="preview.kind === 'text'" class="preview-text">{{ preview.text }}</pre>
          <div v-else class="preview-hint">{{ t("files.previewUnsupported") }}</div>

          <div v-if="preview.error" class="preview-overlay error">{{ preview.error }}</div>
          <div v-else-if="showSpinner" class="preview-overlay">
            <span class="spinner" aria-hidden="true"></span>
            <span>{{ t("files.loading") }}</span>
          </div>
        </div>

        <template #footer>
          <el-button @click="preview.open = false">{{ t("files.close") }}</el-button>
          <el-button type="primary" :icon="Download" @click="download(preview.item)">{{ t("files.download") }}</el-button>
        </template>
      </el-dialog>
    </main>
  </el-config-provider>
</template>
