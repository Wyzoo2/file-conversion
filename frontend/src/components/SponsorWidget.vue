<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { state, t } = app;
</script>

<template>
  <aside class="sponsor" :aria-label="t('sponsor.aria')">
    <button
      class="sponsor-toggle"
      type="button"
      :title="t('sponsor.aria')"
      :aria-expanded="String(state.sponsorOpen)"
      @click="app.toggleSponsor()"
    >
      <span class="sponsor-mark" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
          stroke-linecap="round" stroke-linejoin="round">
          <path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9Z" />
          <path d="M13 3v6h6" />
          <path d="M8.5 15h7" />
          <path d="m12.5 12 3 3-3 3" />
        </svg>
      </span>
    </button>

    <div v-if="state.sponsorOpen" class="sponsor-panel">
      <button class="sponsor-close" type="button" :aria-label="t('sponsor.close')" @click="app.toggleSponsor(false)">×</button>
      <p class="sponsor-title">{{ t("sponsor.title") }}</p>
      <p class="sponsor-sub">{{ t("sponsor.description") }}</p>
      <img class="sponsor-qr" src="/assets/sponsor-qr.jpg" :alt="t('sponsor.qrAlt')">
    </div>
  </aside>
</template>
