<script setup>
import { useApp } from "../stores/app.js";

const { state, t } = useApp();
const steps = ["select", "analyze", "convert", "save"];
</script>

<template>
  <nav class="workflow-steps" :aria-label="t('workflow.aria')">
    <span
      v-for="step in steps"
      :key="step"
      class="workflow-step"
      :class="{ active: state.workflowStep === step }"
    >{{ t(`workflow.${step}`) }}</span>
  </nav>
</template>
