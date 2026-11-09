<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { state, t, canReorderImages } = app;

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
</script>

<template>
  <div class="batch-list">
    <article
      v-for="(file, index) in state.files"
      :key="`${index}-${file.name || 'blank'}`"
      class="batch-item"
      :class="resultFor(index).status"
    >
      <div class="batch-main">
        <p class="batch-name">{{ itemName(file) }}</p>
        <p class="batch-detail">{{ detailFor(index) }}</p>
        <p v-if="Number.isFinite(resultFor(index).elapsedMs)" class="batch-detail">
          {{ t("duration", { seconds: (resultFor(index).elapsedMs / 1000).toFixed(1) }) }}
        </p>
      </div>

      <div class="batch-actions">
        <template v-if="canReorderImages">
          <button
            class="mini-button"
            type="button"
            :disabled="index === 0"
            :title="t('moveUp')"
            @click="app.moveFile(index, 'up')"
          >↑</button>
          <button
            class="mini-button"
            type="button"
            :disabled="index === state.files.length - 1"
            :title="t('moveDown')"
            @click="app.moveFile(index, 'down')"
          >↓</button>
          <button class="mini-button" type="button" :title="t('insertBlank')" @click="app.insertBlankPage(index)">□+</button>
          <button
            v-if="file.isBlankPage"
            class="mini-button"
            type="button"
            :title="t('removeBlank')"
            @click="app.removeBlankPage(index)"
          >✕</button>
        </template>

        <span class="batch-status">{{ app.statusText(resultFor(index)) }}</span>

        <template v-if="resultFor(index).status === 'success' && resultFor(index).result">
          <button class="mini-button" type="button" @click="app.openPreview(resultFor(index).result)">{{ t("preview.open") }}</button>
          <button class="mini-button" type="button" @click="app.saveResult(resultFor(index).result)">{{ t("action.save") }}</button>
        </template>
      </div>
    </article>
  </div>
</template>
