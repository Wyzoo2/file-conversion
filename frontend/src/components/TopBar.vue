<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { state, t, healthText, themePreference } = app;

const themes = ["system", "light", "dark"];
const languages = [
  { value: "zh-CN", label: "中文" },
  { value: "en-US", label: "English" }
];
</script>

<template>
  <div class="topbar">
    <div class="brand-lockup">
      <img class="brand-mouse" src="/assets/mouse-format/mouse-idle.png" alt="" aria-hidden="true">
      <div>
        <p class="eyebrow">FlyingMouse Format</p>
        <div class="brand-title-row">
          <h1>{{ t("brand.title") }}</h1>
          <p class="feedback-line">{{ t("feedback.guide") }}</p>
        </div>
        <p class="author-line">{{ t("brand.usage") }}</p>
      </div>
    </div>

    <div class="topbar-actions">
      <label class="language-field theme-field">
        <span>{{ t("theme.label") }}</span>
        <select
          :value="themePreference"
          :aria-label="t('theme.label')"
          @change="app.setThemePreference($event.target.value)"
        >
          <option v-for="value in themes" :key="value" :value="value">{{ t(`theme.${value}`) }}</option>
        </select>
      </label>

      <label class="language-field">
        <span>{{ t("language.label") }}</span>
        <select
          :value="app.language.value"
          aria-label="语言 / Language"
          @change="app.setLanguage($event.target.value)"
        >
          <option v-for="item in languages" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </label>

      <div class="health" :class="{ ok: state.capabilities }">{{ healthText }}</div>
    </div>
  </div>
</template>
