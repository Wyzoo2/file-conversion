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

function setOption(key, event) {
  app.setOption(key, event.target.value);
}
</script>

<template>
  <aside class="controls" :aria-label="t('settings.aria')">
    <label class="field">
      <span>{{ t("target.label") }}</span>
      <select
        :value="state.target"
        :disabled="!state.files.length || state.isConverting"
        @change="app.setTarget($event.target.value)"
      >
        <option v-if="!state.target" value="" disabled>
          {{ state.files.length ? (state.targets.length ? t("target.placeholder") : t("target.none")) : t("target.placeholder") }}
        </option>
        <option v-for="option in app.targetOptions.value" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
    </label>

    <p v-if="app.showPdfExcelHint.value" class="format-hint">{{ app.pdfExcelHint.value }}</p>
    <p v-if="app.showIcoHint.value" class="format-hint">{{ t("ico.hint") }}</p>

    <div v-if="app.showTextEncoding.value" class="field">
      <label for="textEncoding">{{ t("textEncoding.label") }}</label>
      <select id="textEncoding" :value="state.options.textEncoding" @change="setOption('textEncoding', $event)">
        <option value="auto">{{ t("textEncoding.auto") }}</option>
        <option value="utf-8">{{ t("textEncoding.utf8") }}</option>
        <option value="gb18030">{{ t("textEncoding.gb18030") }}</option>
        <option value="utf-16le">{{ t("textEncoding.utf16le") }}</option>
        <option value="utf-16be">{{ t("textEncoding.utf16be") }}</option>
      </select>
      <p class="field-help">{{ t("textEncoding.hint") }}</p>
    </div>

    <label v-if="app.showVideoCodec.value" class="field">
      <span>{{ t("videoCodec.label") }}</span>
      <select :value="state.options.videoCodec" @change="setOption('videoCodec', $event)">
        <option value="h264">{{ t("videoCodec.h264") }}</option>
        <option value="h265">{{ t("videoCodec.h265") }}</option>
        <option value="av1">{{ t("videoCodec.av1") }}</option>
      </select>
    </label>

    <label v-if="app.showAlphaBackground.value" class="field">
      <span>{{ t("alphaBackground.label") }}</span>
      <select :value="state.options.alphaBackground" @change="setOption('alphaBackground', $event)">
        <option value="white">{{ t("alphaBackground.white") }}</option>
        <option value="black">{{ t("alphaBackground.black") }}</option>
        <option value="0x00ff00">{{ t("alphaBackground.green") }}</option>
        <option value="0xff00ff">{{ t("alphaBackground.magenta") }}</option>
      </select>
    </label>

    <label v-if="app.showPdfAction.value" class="field">
      <span>{{ t("pdfAction.label") }}</span>
      <select :value="state.options.pdfAction" @change="setOption('pdfAction', $event)">
        <option v-if="state.files.length > 1" value="merge">{{ t("pdfAction.merge") }}</option>
        <option value="">{{ t("pdfAction.split") }}</option>
        <option value="encrypt">{{ t("pdfAction.encrypt") }}</option>
        <option value="decrypt">{{ t("pdfAction.decrypt") }}</option>
      </select>
    </label>

    <label v-if="app.showPdfPassword.value" class="field">
      <span>{{ t("pdfPassword.label") }}</span>
      <input v-model="state.options.password" type="password" autocomplete="off">
    </label>

    <label v-if="app.showPdfSplitMode.value" class="field">
      <span>{{ t("pdfSplitMode.label") }}</span>
      <select :value="state.options.splitMode" @change="setOption('splitMode', $event)">
        <option value="page">{{ t("pdfSplitMode.page") }}</option>
        <option value="group">{{ t("pdfSplitMode.group") }}</option>
      </select>
    </label>

    <label v-if="app.showPdfGroupSize.value" class="field">
      <span>{{ t("pdfGroupSize.label") }}</span>
      <input v-model="state.options.groupSize" type="number" min="2" max="999" inputmode="numeric">
    </label>

    <label v-if="app.showImagePdfMode.value" class="field">
      <span>{{ t("imagePdfMode.label") }}</span>
      <select :value="state.options.imagePdfMode" @change="setOption('imagePdfMode', $event)">
        <option value="merge">{{ t("imagePdfMode.merge") }}</option>
        <option value="separate" :disabled="app.hasBlankPages.value">{{ t("imagePdfMode.separate") }}</option>
      </select>
    </label>

    <button class="primary-button" type="button" :disabled="!app.canConvert.value" @click="app.convertCurrent()">
      {{ t("action.convert") }}
    </button>

    <ProgressPanel v-if="app.progressView.value.visible" />

    <div :class="statusClass" role="status">{{ state.status.render() }}</div>

    <button
      v-if="state.converted"
      class="ghost-button preview-button"
      type="button"
      @click="app.openPreview(state.converted)"
    >{{ t("preview.open") }}</button>

    <button
      v-if="state.converted"
      class="download-button"
      type="button"
      @click="app.saveResult(state.converted)"
    >{{ t("action.save") }} {{ state.converted.fileName }}</button>

    <button
      v-if="successCount > 1"
      class="download-button"
      type="button"
      @click="app.saveAllResults()"
    >{{ t("action.saveAll") }}</button>
  </aside>
</template>
