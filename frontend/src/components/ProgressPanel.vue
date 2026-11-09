<script setup>
import { useApp } from "../stores/app.js";

const { t, progressView } = useApp();
</script>

<template>
  <div class="progress-panel" :class="progressView.type">
    <div class="progress-header">
      <span>{{ progressView.label }}</span>
      <span>{{ progressView.percent }}</span>
    </div>
    <div
      class="progress-track"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="progressView.valueNow"
      :aria-label="progressView.label"
      :aria-valuetext="progressView.ariaText"
    >
      <div class="progress-fill" :style="{ width: progressView.width }"></div>
    </div>
    <div v-if="progressView.detail" class="progress-details">{{ progressView.detail }}</div>
    <div class="progress-summary">
      <span>{{ progressView.batch }}</span>
      <span role="timer" aria-live="off">{{ progressView.elapsed }}</span>
    </div>
  </div>
</template>
