<script setup>
import { useApp } from "../stores/app.js";
import BrandMark from "./BrandMark.vue";

const app = useApp();
const { t } = app;
</script>

<template>
  <div class="boot">
    <span class="brand-mark boot-mark" aria-hidden="true">
      <BrandMark :size="18" />
    </span>
    <p class="boot-text">{{ t("boot.checking") }}</p>
    <span class="boot-bar" aria-hidden="true"><i></i></span>
  </div>
</template>
