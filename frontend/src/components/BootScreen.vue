<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { t } = app;
</script>

<template>
  <div class="boot">
    <span class="brand-mark boot-mark" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"
        stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 8h11l-3-3" />
        <path d="M20 16H9l3 3" />
      </svg>
    </span>
    <p class="boot-text">{{ t("boot.checking") }}</p>
    <span class="boot-bar" aria-hidden="true"><i></i></span>
  </div>
</template>
