<script setup>
import { ref } from "vue";
import { useApp } from "../stores/app.js";
import BatchList from "./BatchList.vue";

const app = useApp();
const { state, t, summary } = app;

const fileInput = ref(null);
const folderInput = ref(null);
const dragging = ref(false);

function openFilePicker() {
  if (state.isConverting) return;
  fileInput.value?.click();
}

function openFolderPicker() {
  if (state.isConverting) return;
  folderInput.value?.click();
}

function onFilePicked(event) {
  const files = event.target.files;
  if (files?.length) void app.acceptFiles(files);
  event.target.value = "";
}

function onFolderPicked(event) {
  const files = event.target.files;
  if (files?.length) void app.acceptFiles(files);
  event.target.value = "";
}

function onDragOver(event) {
  event.preventDefault();
  if (state.isConverting) return;
  dragging.value = true;
}

function onDragLeave() {
  dragging.value = false;
}

async function onDrop(event) {
  event.preventDefault();
  dragging.value = false;
  if (state.isConverting) return;

  const items = [...(event.dataTransfer?.items || [])];
  const entries = items.map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  const hasDirectory = entries.some((entry) => entry?.isDirectory);

  if (hasDirectory) {
    const collected = [];
    let folderName = "";
    try {
      for (const entry of entries) {
        await collectEntryFiles(entry, collected, (name) => { folderName = folderName || name; });
      }
    } catch {
      return;
    }
    if (collected.length) {
      void app.acceptFiles(collected, { folderName });
      return;
    }
  }
  void app.acceptFiles(event.dataTransfer.files);
}

async function collectEntryFiles(entry, collected, onDirectoryName) {
  if (!entry) return;
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    if (file) collected.push(file);
    return;
  }
  if (entry.isDirectory) {
    onDirectoryName?.(entry.name);
    const reader = entry.createReader();
    let batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    while (batch?.length) {
      for (const child of batch) await collectEntryFiles(child, collected, onDirectoryName);
      batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    }
  }
}
</script>

<template>
  <div>
    <input id="file-input" ref="fileInput" type="file" class="sr-only" multiple @change="onFilePicked">
    <input ref="folderInput" type="file" class="sr-only" webkitdirectory @change="onFolderPicked">

    <div
      class="dropzone"
      :class="{ dragging, 'is-compact': state.files.length }"
      role="button"
      tabindex="0"
      :aria-label="t('drop.aria')"
      :aria-disabled="String(state.isConverting)"
      @click="openFilePicker"
      @keydown.enter.prevent="openFilePicker"
      @keydown.space.prevent="openFilePicker"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <span class="dropzone-icon" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"
          stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 16V4" />
          <path d="m7 9 5-5 5 5" />
          <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
        </svg>
      </span>
      <p class="dropzone-title">{{ t("drop.title") }}</p>
      <p class="dropzone-sub">{{ app.dropHint.value }}</p>
      <div class="dropzone-actions">
        <button class="btn-primary btn-sm" type="button" :disabled="state.isConverting" @click.stop="openFilePicker">
          {{ t("drop.pick") }}
        </button>
        <button class="btn-ghost btn-sm" type="button" :disabled="state.isConverting" @click.stop="openFolderPicker">
          {{ t("drop.folder") }}
        </button>
      </div>
    </div>

    <div v-if="state.files.length > 1" class="file-strip">
      <div style="min-width: 0">
        <p class="file-name">{{ summary.name }}</p>
        <p class="file-meta">{{ summary.meta }}</p>
      </div>
    </div>

    <BatchList v-if="state.files.length" />
    <div v-else class="empty-state" style="margin-top: 16px">{{ t("workspace.empty") }}</div>
  </div>
</template>
