<script setup>
import { computed } from "vue";
import { useApp } from "../stores/app.js";
import ProgressPanel from "./ProgressPanel.vue";

const app = useApp();
const { state, t } = app;

const successCount = computed(() => state.batchResults.filter(
  (item) => item.status === "success" && item.result
).length);

const statusClass = computed(() => ["status-box", state.status.type].filter(Boolean).join(" "));

const targetPlaceholder = computed(() => {
  if (!state.files.length) return t("target.placeholder");
  return state.targets.length ? t("target.placeholder") : t("target.none");
});

const missingEngines = computed(() => (app.enginesTotal || 0) - (app.enginesReady.value || 0));

const resultName = computed(() => state.converted?.fileName || "");

function setOption(key, event) {
  app.setOption(key, event.target.value);
}
</script>

<template>
  <aside class="ws-side" :aria-label="t('settings.aria')">
    <div class="side-block">
      <p class="kicker">{{ t("side.kicker") }}</p>
      <h3 class="side-h">{{ t("side.title") }}</h3>
      <p class="side-note">{{ t("side.sub") }}</p>

      <label class="field">
        <span class="field-label">{{ t("target.label") }}</span>
        <select
          class="select"
          :value="state.target"
          :disabled="!state.files.length || state.isConverting"
          @change="app.setTarget($event.target.value)"
        >
          <option v-if="!state.target" value="" disabled>{{ targetPlaceholder }}</option>
          <option v-for="option in app.targetOptions.value" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </label>

      <p v-if="app.showPdfExcelHint.value" class="field-hint">{{ app.pdfExcelHint.value }}</p>
      <p v-if="app.showIcoHint.value" class="field-hint">{{ t("ico.hint") }}</p>

      <div v-if="app.showTextEncoding.value" class="field">
        <label for="textEncoding">{{ t("textEncoding.label") }}</label>
        <select id="textEncoding" class="select" :value="state.options.textEncoding" @change="setOption('textEncoding', $event)">
          <option value="auto">{{ t("textEncoding.auto") }}</option>
          <option value="utf-8">{{ t("textEncoding.utf8") }}</option>
          <option value="gb18030">{{ t("textEncoding.gb18030") }}</option>
          <option value="utf-16le">{{ t("textEncoding.utf16le") }}</option>
          <option value="utf-16be">{{ t("textEncoding.utf16be") }}</option>
        </select>
        <p class="field-hint">{{ t("textEncoding.hint") }}</p>
      </div>

      <label v-if="app.showVideoCodec.value" class="field">
        <span class="field-label">{{ t("videoCodec.label") }}</span>
        <select class="select" :value="state.options.videoCodec" @change="setOption('videoCodec', $event)">
          <option value="h264">{{ t("videoCodec.h264") }}</option>
          <option value="h265">{{ t("videoCodec.h265") }}</option>
          <option value="av1">{{ t("videoCodec.av1") }}</option>
        </select>
      </label>

      <label v-if="app.showAlphaBackground.value" class="field">
        <span class="field-label">{{ t("alphaBackground.label") }}</span>
        <select class="select" :value="state.options.alphaBackground" @change="setOption('alphaBackground', $event)">
          <option value="white">{{ t("alphaBackground.white") }}</option>
          <option value="black">{{ t("alphaBackground.black") }}</option>
          <option value="0x00ff00">{{ t("alphaBackground.green") }}</option>
          <option value="0xff00ff">{{ t("alphaBackground.magenta") }}</option>
        </select>
      </label>

      <label v-if="app.showPdfAction.value" class="field">
        <span class="field-label">{{ t("pdfAction.label") }}</span>
        <select class="select" :value="state.options.pdfAction" @change="setOption('pdfAction', $event)">
          <option v-if="state.files.length > 1" value="merge">{{ t("pdfAction.merge") }}</option>
          <option value="">{{ t("pdfAction.split") }}</option>
          <option value="encrypt">{{ t("pdfAction.encrypt") }}</option>
          <option value="decrypt">{{ t("pdfAction.decrypt") }}</option>
        </select>
      </label>

      <label v-if="app.showPdfPassword.value" class="field">
        <span class="field-label">{{ t("pdfPassword.label") }}</span>
        <input v-model="state.options.password" class="input" type="password" autocomplete="off">
      </label>

      <label v-if="app.showPdfSplitMode.value" class="field">
        <span class="field-label">{{ t("pdfSplitMode.label") }}</span>
        <select class="select" :value="state.options.splitMode" @change="setOption('splitMode', $event)">
          <option value="page">{{ t("pdfSplitMode.page") }}</option>
          <option value="group">{{ t("pdfSplitMode.group") }}</option>
        </select>
      </label>

      <label v-if="app.showPdfGroupSize.value" class="field">
        <span class="field-label">{{ t("pdfGroupSize.label") }}</span>
        <input v-model="state.options.groupSize" class="input" type="number" min="2" max="999" inputmode="numeric">
      </label>

      <label v-if="app.showImagePdfMode.value" class="field">
        <span class="field-label">{{ t("imagePdfMode.label") }}</span>
        <select class="select" :value="state.options.imagePdfMode" @change="setOption('imagePdfMode', $event)">
          <option value="merge">{{ t("imagePdfMode.merge") }}</option>
          <option value="separate" :disabled="app.hasBlankPages.value">{{ t("imagePdfMode.separate") }}</option>
        </select>
      </label>

      <p v-if="missingEngines > 0" class="field-hint">{{ t("side.engineHint") }}</p>
    </div>

    <div class="side-sep"></div>

    <button class="btn-primary btn-block" type="button" :disabled="!app.canConvert.value" @click="app.convertCurrent()">
      {{ t("action.convert") }}
    </button>

    <ProgressPanel v-if="app.progressView.value.visible" />

    <div :class="statusClass" role="status">{{ state.status.render() }}</div>

    <div v-if="state.converted" class="side-block">
      <h3 class="side-h">{{ t("side.result") }}</h3>
      <div class="result-row">
        <span>{{ t("side.fileName") }}</span>
        <b>{{ resultName }}</b>
      </div>
      <div class="result-actions">
        <button class="btn-ghost btn-sm" type="button" @click="app.openPreview(state.converted)">{{ t("preview.open") }}</button>
        <button class="btn-primary btn-sm" type="button" @click="app.saveResult(state.converted)">{{ t("action.save") }}</button>
      </div>
    </div>

    <button
      v-if="successCount > 1"
      class="btn-ghost btn-block btn-sm"
      type="button"
      @click="app.saveAllResults()"
    >{{ t("action.saveAll") }}</button>
  </aside>
</template>
