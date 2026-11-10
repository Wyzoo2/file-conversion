<script setup>
import { computed } from "vue";
import { useApp } from "../stores/app.js";

const app = useApp();
const { t, formatGroups } = app;

const experimental = computed(() => {
  const set = new Set();
  for (const group of formatGroups.value) {
    for (const ext of group.experimentalInputs || []) set.add(ext);
  }
  return [...set].sort();
});

function tags(group) {
  return (group.inputs || []).map((ext) => (ext === "*" ? t("category.any") : ext));
}
</script>

<template>
  <div class="panel">
    <header class="panel-head-main">
      <div class="panel-title">
        <p class="kicker">{{ t("formats.kicker") }}</p>
        <h2>{{ t("formats.head") }}</h2>
        <small>{{ t("formats.lead") }}</small>
      </div>
      <div class="panel-actions">
        <span class="tag tag-neutral">{{ formatGroups.length }}</span>
      </div>
    </header>

    <table class="matrix-table">
      <thead>
        <tr>
          <th>{{ t("formats.colCategory") }}</th>
          <th class="col-inputs">{{ t("formats.colInputs") }}</th>
          <th class="col-targets">{{ t("formats.colTargets") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="group in formatGroups" :key="group.key">
          <td class="matrix-cat">{{ app.categoryLabel(group.key) }}</td>
          <td class="col-inputs" :data-label="t('formats.colInputs')">
            <div class="matrix-exts">
              <span v-for="ext in tags(group)" :key="`${group.key}-in-${ext}`" class="ext-tag">{{ ext }}</span>
            </div>
          </td>
          <td class="col-targets" :data-label="t('formats.colTargets')">
            <div v-if="group.targets?.length" class="matrix-exts">
              <span v-for="ext in group.targets" :key="`${group.key}-out-${ext}`" class="ext-tag out">{{ ext }}</span>
            </div>
            <span v-else class="ext-tag">—</span>
          </td>
        </tr>
      </tbody>
    </table>

    <p v-if="experimental.length" class="matrix-note">
      {{ t("formats.experimental", { formats: experimental.join(", ") }) }}
    </p>
    <p class="matrix-note">{{ t("formats.description") }}</p>
  </div>
</template>
