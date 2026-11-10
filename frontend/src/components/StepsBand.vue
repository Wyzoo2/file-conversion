<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { t } = app;

const steps = [
  { no: "01", title: "steps.s1t", desc: "steps.s1d" },
  { no: "02", title: "steps.s2t", desc: "steps.s2d" },
  { no: "03", title: "steps.s3t", desc: "steps.s3d" }
];
</script>

<template>
  <section id="about" class="steps wrap">
    <div class="steps-head">
      <div>
        <p class="kicker">{{ t("steps.kicker") }}</p>
        <h2>{{ t("steps.head") }}</h2>
      </div>
    </div>

    <ol class="steps-grid">
      <li v-for="(step, index) in steps" :key="step.no" class="step" v-reveal="{ delay: index * 60 }">
        <span class="step-no">{{ step.no }}</span>
        <b>{{ t(step.title) }}</b>
        <p>{{ t(step.desc) }}</p>
      </li>
    </ol>
  </section>
</template>
