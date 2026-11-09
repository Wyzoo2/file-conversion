<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { state, t } = app;
</script>

<template>
  <aside class="sponsor-widget" :aria-label="t('sponsor.aria')">
    <button
      class="sponsor-toggle"
      type="button"
      :title="t('sponsor.aria')"
      :aria-expanded="String(state.sponsorOpen)"
      @click="app.toggleSponsor()"
    >
      <img class="sponsor-mouse" src="/assets/mouse-format/mouse-idle.png" alt="🐭">
    </button>

    <div v-if="state.sponsorOpen" class="sponsor-panel">
      <button class="sponsor-close" type="button" :aria-label="t('sponsor.close')" @click="app.toggleSponsor(false)">×</button>
      <p class="sponsor-title">{{ t("sponsor.title") }}</p>
      <p class="sponsor-sub">{{ t("sponsor.description") }}</p>
      <img class="sponsor-qr" src="/assets/sponsor-qr.jpg" :alt="t('sponsor.qrAlt')">
    </div>
  </aside>
</template>
