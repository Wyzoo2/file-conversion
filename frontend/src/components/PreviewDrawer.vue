<script setup>
import { onBeforeUnmount, onMounted } from "vue";
import { useApp } from "../stores/app.js";
import { withToken } from "../lib/api.js";

const app = useApp();
const { state, t } = app;

function onKeydown(event) {
  if (event.key === "Escape" && state.preview.open) app.closePreview();
}

onMounted(() => document.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => document.removeEventListener("keydown", onKeydown));
</script>

<template>
  <div v-if="state.preview.open" class="preview-backdrop" @click="app.closePreview()"></div>

  <aside
    v-if="state.preview.open"
    class="preview-drawer"
    role="dialog"
    aria-modal="true"
    :aria-label="t('preview.title')"
  >
    <div class="preview-header">
      <div style="min-width: 0">
        <p class="preview-eyebrow">{{ t("preview.eyebrow") }}</p>
        <h2>{{ state.preview.result?.fileName || t("preview.title") }}</h2>
        <p class="preview-meta">{{ state.preview.meta }}</p>
      </div>
      <button class="preview-close" type="button" :aria-label="t('preview.close')" @click="app.closePreview()">×</button>
    </div>

    <div class="preview-content">
      <p v-if="state.preview.loading" class="preview-loading">{{ t("preview.loading") }}</p>

      <div v-else-if="state.preview.error || !state.preview.kind" class="preview-fallback">
        <p class="preview-fallback-name">{{ state.preview.result?.fileName }}</p>
        <p>{{ state.preview.error || t("preview.unsupported") }}</p>
        <p class="preview-fallback-meta">{{ state.preview.meta }}</p>
      </div>

      <img
        v-else-if="state.preview.kind === 'image'"
        class="preview-image"
        :src="withToken(state.preview.result.previewUrl)"
        :alt="state.preview.result.fileName"
      >

      <iframe
        v-else-if="state.preview.kind === 'pdf'"
        class="preview-frame"
        :src="withToken(state.preview.result.previewUrl)"
        :title="state.preview.result.fileName"
      ></iframe>

      <audio
        v-else-if="state.preview.kind === 'audio'"
        class="preview-audio"
        controls
        preload="metadata"
        :src="withToken(state.preview.result.previewUrl)"
      ></audio>

      <video
        v-else-if="state.preview.kind === 'video'"
        class="preview-video"
        controls
        preload="metadata"
        :src="withToken(state.preview.result.previewUrl)"
      ></video>

      <pre v-else-if="state.preview.kind === 'text'" class="preview-text">{{ state.preview.text }}</pre>
    </div>
  </aside>
</template>
