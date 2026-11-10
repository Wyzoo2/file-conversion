<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { state, t, canReorderImages } = app;

const STATUS_CLASS = {
  pending: "tag-neutral",
  converting: "tag-brand",
  success: "tag-ok",
  error: "tag-bad"
};

function resultFor(index) {
  return state.batchResults[index] || { status: "pending", detail: "" };
}

function itemName(file) {
  return file?.isBlankPage ? t("blankPage") : file.name;
}

function detailFor(index) {
  const item = resultFor(index);
  return item.detail || app.statusText(item);
}

function statusPill(index) {
  return STATUS_CLASS[resultFor(index).status] || "tag-neutral";
}
</script>

<template>
  <div class="queue" :aria-label="t('queue.aria')">
    <article
      v-for="(file, index) in state.files"
      :key="`${index}-${file.name || 'blank'}`"
      class="queue-row"
      :class="{ 'is-error': resultFor(index).status === 'error' }"
    >
      <div class="queue-lead">
        <p class="queue-name">{{ itemName(file) }}</p>
        <p class="queue-meta">{{ detailFor(index) }}</p>
        <p v-if="Number.isFinite(resultFor(index).elapsedMs)" class="queue-meta">
          {{ t("duration", { seconds: (resultFor(index).elapsedMs / 1000).toFixed(1) }) }}
        </p>
      </div>

      <div class="queue-actions">
        <template v-if="canReorderImages">
          <button class="mini-btn" type="button" :disabled="index === 0" :title="t('moveUp')" @click="app.moveFile(index, 'up')">↑</button>
          <button class="mini-btn" type="button" :disabled="index === state.files.length - 1" :title="t('moveDown')" @click="app.moveFile(index, 'down')">↓</button>
          <button class="mini-btn" type="button" :title="t('insertBlank')" @click="app.insertBlankPage(index)">□+</button>
          <button v-if="file.isBlankPage" class="mini-btn" type="button" :title="t('removeBlank')" @click="app.removeBlankPage(index)">✕</button>
        </template>

        <span class="tag" :class="statusPill(index)">{{ app.statusText(resultFor(index)) }}</span>

        <template v-if="resultFor(index).status === 'success' && resultFor(index).result">
          <button class="mini-btn" type="button" @click="app.openPreview(resultFor(index).result)">{{ t("preview.open") }}</button>
          <button class="mini-btn" type="button" @click="app.saveResult(resultFor(index).result)">{{ t("action.save") }}</button>
        </template>
      </div>
    </article>
  </div>
</template>
