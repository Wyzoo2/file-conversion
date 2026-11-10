<script setup>
import { useApp } from "../stores/app.js";
import BrandMark from "./BrandMark.vue";

const app = useApp();
const { t } = app;

const navItems = [
  { id: "workspace", key: "nav.workspace" },
  { id: "formats", key: "nav.formats" },
  { id: "about", key: "nav.about" }
];

function goSection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function pickFiles() {
  const input = document.getElementById("file-input");
  if (input) input.click();
}
</script>

<template>
  <footer class="site-foot">
    <div class="wrap">
      <div class="foot-inner">
        <div class="foot-brand">
          <span class="foot-mark" aria-hidden="true">
            <BrandMark :size="14" />
          </span>
          <div>
            <b>{{ t("login.brand") }}</b>
            <small>Cloud Convert</small>
          </div>
        </div>
        <nav class="foot-links">
          <button v-for="item in navItems" :key="item.id" type="button" @click="goSection(item.id)">
            {{ t(item.key) }}
          </button>
          <button type="button" @click="pickFiles">{{ t("footer.action") }}</button>
        </nav>
      </div>
      <div class="foot-note">{{ t("footer.note") }}</div>
    </div>
  </footer>
</template>
