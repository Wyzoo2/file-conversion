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
  <section class="drop-panel" :aria-label="t('upload.aria')">
    <input ref="fileInput" type="file" class="sr-only" multiple @change="onFilePicked">
    <input ref="folderInput" type="file" class="sr-only" webkitdirectory @change="onFolderPicked">

    <button
      class="drop-zone"
      :class="{ dragging }"
      type="button"
      :aria-disabled="String(state.isConverting)"
      @click="openFilePicker"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <span class="mouse-stage" aria-hidden="true">
        <img class="mouse-mascot" :src="app.mouseSrc()" :data-state="state.mouseState" alt="">
      </span>
      <span class="drop-main">{{ t("upload.title") }}</span>
      <span class="drop-sub">{{ app.dropHint.value }}</span>
      <span class="drop-folder-line">
        <button class="ghost-button" type="button" :disabled="state.isConverting" @click.stop="openFolderPicker">
          {{ t("upload.chooseFolder") }}
        </button>
      </span>
    </button>

    <div v-if="state.files.length" class="file-strip">
      <div>
        <p class="file-name">{{ summary.name }}</p>
        <p class="file-meta">{{ summary.meta }}</p>
      </div>
      <button class="ghost-button" type="button" :disabled="state.isConverting" @click="app.clearFiles()">
        {{ t("action.clear") }}
      </button>
    </div>

    <BatchList v-if="state.files.length" />
  </section>
</template>
