<script setup>
import { computed } from "vue";
import { useApp } from "../stores/app.js";

const app = useApp();
const { t, inputFormatCount, targetFormatCount, enginesReady, enginesTotal, uploadLimitText, engineList } = app;

// 右侧面板只展示最能代表能力的四个引擎
const PRIMARY = ["libreoffice", "pandoc", "poppler", "ffmpeg"];

const engines = computed(() => {
  const map = new Map(engineList.value.map((item) => [item.key, item]));
  return PRIMARY.map((key) => map.get(key)).filter(Boolean);
});

const pairs = [
  { from: "docx", to: "pdf" },
  { from: "xlsx", to: "csv" },
  { from: "pdf", to: "png" },
  { from: "md", to: "docx" }
];

const stats = computed(() => [
  { label: t("intro.statInputs"), value: inputFormatCount.value || "—", unit: t("intro.unitCount") },
  { label: t("intro.statTargets"), value: targetFormatCount.value || "—", unit: t("intro.unitCount") },
  { label: t("intro.statLimit"), value: uploadLimitText.value, unit: t("intro.unitSize") },
  { label: t("intro.statEngines"), value: `${enginesReady.value} / ${enginesTotal}`, unit: t("intro.unitEngine") }
]);

function pickFiles() {
  const input = document.getElementById("file-input");
  if (input) input.click();
}

function goFormats() {
  const el = document.getElementById("formats");
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}
</script>

<template>
  <section class="hero wrap">
    <div class="hero-copy">
      <p class="kicker">{{ t("intro.kicker") }}</p>
      <h1>{{ t("intro.t1") }}<br>{{ t("intro.t2") }}{{ t("intro.glue") }}<em>{{ t("intro.t3") }}</em></h1>
      <p class="lede">{{ t("intro.lede") }}</p>
      <div class="cta">
        <button class="btn-primary" type="button" @click="pickFiles">{{ t("intro.ctaPrimary") }}</button>
        <button class="btn-ghost" type="button" @click="goFormats">{{ t("intro.ctaSecondary") }}</button>
      </div>
    </div>

    <aside class="hero-panel" v-reveal>
      <div class="panel-head">
        <span>Conversion panel</span>
        <b>● LIVE</b>
      </div>

      <div class="glass">
        <h3>{{ t("intro.panelTitle") }}</h3>
        <div class="big-num">
          <b>{{ enginesReady }}</b>
          <span>/ {{ enginesTotal }} {{ t("intro.readySuffix") }}</span>
        </div>

        <div class="g-rows">
          <div v-for="item in engines" :key="item.key" class="g-row">
            <span>{{ t(`engine.${item.key}`) }}</span>
            <b v-if="item.enabled"><i class="dot"></i>{{ t("intro.stateReady") }}</b>
            <b v-else-if="item.pending" class="muted">{{ t("intro.stateChecking") }}</b>
            <b v-else class="off">{{ t("intro.stateMissing") }}</b>
          </div>
        </div>

        <div class="chips">
          <span v-for="pair in pairs" :key="`${pair.from}-${pair.to}`">{{ pair.from }} → {{ pair.to }}</span>
        </div>
      </div>

      <div class="panel-foot">
        <span>
          <b>{{ inputFormatCount }}</b> {{ t("intro.footInputs") }} ·
          <b>{{ targetFormatCount }}</b> {{ t("intro.footOutputs") }}
        </span>
        <span>{{ uploadLimitText }} {{ t("intro.footLimit") }}</span>
      </div>
    </aside>
  </section>

  <div class="wrap">
    <div class="stats">
      <div v-for="(item, index) in stats" :key="item.label" class="stat" v-reveal="{ delay: index * 50 }">
        <span>{{ item.label }}</span>
        <b>{{ item.value }}<i v-if="item.unit">{{ item.unit }}</i></b>
      </div>
    </div>
  </div>
</template>
