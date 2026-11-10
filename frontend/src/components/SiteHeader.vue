<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useApp } from "../stores/app.js";
import BrandMark from "./BrandMark.vue";

const app = useApp();
const { state, t, language } = app;

const scrolled = ref(false);
const menuOpen = ref(false);
const userMenuOpen = ref(false);
const activeSection = ref("workspace");

const user = computed(() => state.auth.user);

const navItems = computed(() => [
  { id: "workspace", label: t("nav.workspace") },
  { id: "formats", label: t("nav.formats") },
  { id: "about", label: t("nav.about") }
]);

let raf = 0;
let observer = null;

function onScroll() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    scrolled.value = window.scrollY > 4;
  });
}

function onDocumentClick() {
  userMenuOpen.value = false;
}

function goSection(id) {
  menuOpen.value = false;
  userMenuOpen.value = false;
  activeSection.value = id;
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function goHome() {
  menuOpen.value = false;
  if (state.auth.view !== "workspace") {
    app.closeLogin();
    return;
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
  activeSection.value = "workspace";
}

function signOut() {
  userMenuOpen.value = false;
  app.signOut();
}

function openFiles() {
  menuOpen.value = false;
  userMenuOpen.value = false;
  app.openLibrary();
}

onMounted(() => {
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  document.addEventListener("click", onDocumentClick);

  const targets = navItems.value.map((item) => document.getElementById(item.id)).filter(Boolean);
  if (targets.length && typeof IntersectionObserver === "function") {
    observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) activeSection.value = visible.target.id;
    }, { rootMargin: "-25% 0px -60% 0px", threshold: [0, 0.2, 0.5] });
    targets.forEach((el) => observer.observe(el));
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
  document.removeEventListener("click", onDocumentClick);
  if (raf) cancelAnimationFrame(raf);
  if (observer) observer.disconnect();
});
</script>

<template>
  <header class="site-header" :class="{ 'is-scrolled': scrolled }">
    <div class="brand" @click="goHome">
      <span class="brand-mark" aria-hidden="true">
        <BrandMark :size="16" />
      </span>
      <span class="brand-text">
        <b>{{ t("login.brand") }}</b>
        <small>Cloud Convert</small>
      </span>
    </div>

    <nav class="nav" :aria-label="t('nav.aria')">
      <button
        v-for="item in navItems"
        :key="item.id"
        class="nav-link"
        :class="{ active: activeSection === item.id }"
        type="button"
        @click="goSection(item.id)"
      >{{ item.label }}</button>
    </nav>

    <div class="header-right">
      <div class="lang" role="group" :aria-label="t('language.label')">
        <button class="lang-btn" :class="{ active: language === 'zh-CN' }" type="button" @click="app.setLanguage('zh-CN')">中</button>
        <button class="lang-btn" :class="{ active: language === 'en-US' }" type="button" @click="app.setLanguage('en-US')">EN</button>
      </div>

      <template v-if="user">
        <div class="user-menu" @click.stop>
          <button
            class="user-trigger"
            type="button"
            :aria-label="user.username"
            :aria-expanded="userMenuOpen"
            @click="userMenuOpen = !userMenuOpen"
          >
            <span class="user">{{ user.username }}</span>
            <svg class="user-caret" :class="{ open: userMenuOpen }" viewBox="0 0 24 24" width="13" height="13"
              fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          <div v-if="userMenuOpen" class="menu-pop">
            <button type="button" @click="openFiles">{{ t("nav.files") }}</button>
            <button type="button" @click="goSection('workspace')">{{ t("nav.workspace") }}</button>
            <span class="menu-sep" aria-hidden="true"></span>
            <button type="button" class="danger" @click="signOut">{{ t("auth.logout") }}</button>
          </div>
        </div>
      </template>
      <template v-else>
        <button class="btn-auth" type="button" @click="app.openLogin()">{{ t("auth.login") }}</button>
      </template>

      <button class="menu-btn" type="button" :aria-label="t('nav.aria')" @click="menuOpen = true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" aria-hidden="true">
          <path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" />
        </svg>
      </button>
    </div>
  </header>

  <transition name="fade">
    <div v-if="menuOpen" class="drawer-mask" @click="menuOpen = false"></div>
  </transition>
  <transition name="slide">
    <aside v-if="menuOpen" class="drawer" role="dialog" :aria-label="t('nav.aria')">
      <div class="drawer-head">
        <span class="drawer-title">{{ t("nav.aria") }}</span>
        <button class="drawer-close" type="button" :aria-label="t('preview.close')" @click="menuOpen = false">×</button>
      </div>
      <nav class="drawer-nav">
        <button
          v-for="item in navItems"
          :key="item.id"
          class="drawer-item"
          :class="{ active: activeSection === item.id }"
          type="button"
          @click="goSection(item.id)"
        >{{ item.label }}</button>
      </nav>
      <div class="drawer-foot">
        <div class="lang" style="align-self: flex-start">
          <button class="lang-btn" :class="{ active: language === 'zh-CN' }" type="button" @click="app.setLanguage('zh-CN')">中</button>
          <button class="lang-btn" :class="{ active: language === 'en-US' }" type="button" @click="app.setLanguage('en-US')">EN</button>
        </div>
        <template v-if="user">
          <button class="btn-ghost btn-block" type="button" @click="menuOpen = false; signOut()">{{ t("auth.logout") }}</button>
        </template>
        <template v-else>
          <button class="btn-primary btn-block" type="button" @click="menuOpen = false; app.openLogin()">{{ t("auth.login") }}</button>
        </template>
      </div>
    </aside>
  </transition>
</template>
