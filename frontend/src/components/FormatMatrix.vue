<script setup>
import { computed } from "vue";
import { useApp } from "../stores/app.js";

const app = useApp();
const { t, formatGroups } = app;
const separator = computed(() => (app.language.value === "en-US" ? ": " : "："));
</script>

<template>
  <section class="matrix" :aria-label="t('formats.aria')">
    <div class="matrix-header">
      <h2>{{ t("formats.title") }}</h2>
      <p>{{ t("formats.description") }}</p>
    </div>
    <div class="format-table">
      <article v-for="group in formatGroups" :key="group.key" class="format-item">
        <h3>{{ app.categoryLabel(group.key) }}</h3>
        <p>{{ t("input") }}{{ separator }}{{ group.inputs.join(", ") }}</p>
        <p>{{ t("output") }}{{ separator }}{{ group.targets.join(", ") }}</p>
        <p v-if="group.experimentalInputs?.length" class="format-note">
          {{ t("formats.experimental", { formats: group.experimentalInputs.join(", ") }) }}
        </p>
      </article>
    </div>
  </section>
</template>
