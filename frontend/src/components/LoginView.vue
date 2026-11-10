<script setup>
import { ref } from "vue";
import { useApp } from "../stores/app.js";

const app = useApp();
const { t, inputFormatCount, targetFormatCount, enginesReady, enginesTotal } = app;

const stats = [
  { label: "intro.statInputs", value: () => inputFormatCount.value, unit: "intro.unitCount" },
  { label: "intro.statTargets", value: () => targetFormatCount.value, unit: "intro.unitCount" },
  { label: "intro.statEngines", value: () => `${enginesReady.value}/${enginesTotal}`, unit: "intro.unitEngine" }
];

const username = ref("");
const password = ref("");
const remember = ref(true);
const loading = ref(false);
const errorUser = ref("");
const errorPass = ref("");

const sideChips = ["docx → pdf", "xlsx → csv", "pdf → png", "md → docx", "png → ico"];

function submit() {
  if (loading.value) return;
  errorUser.value = username.value.trim() ? "" : t("login.errorUser");
  errorPass.value = password.value ? "" : t("login.errorPass");
  if (errorUser.value || errorPass.value) return;

  loading.value = true;
  // 演示模式：不请求后端，直接写入本地登录态
  window.setTimeout(() => {
    loading.value = false;
    app.signIn(username.value, { remember: remember.value });
  }, 380);
}

function continueAsGuest() {
  app.closeLogin();
}
</script>

<template>
  <div class="auth">
    <aside class="auth-brand">
      <div>
        <div class="auth-brand-top">
          <span class="brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"
              stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 8h11l-3-3" />
              <path d="M20 16H9l3 3" />
            </svg>
          </span>
          <div>
            <b>{{ t("login.brand") }}</b>
            <small>Cloud Convert</small>
          </div>
        </div>

        <h2 style="margin-top: 40px">{{ t("login.sideT1") }}</h2>
        <p>{{ t("login.sideD") }}</p>

        <ul class="auth-chips">
          <li v-for="chip in sideChips" :key="chip" class="auth-chip">{{ chip }}</li>
        </ul>

        <dl class="auth-stats">
          <div v-for="item in stats" :key="item.label">
            <dt>{{ t(item.label) }}</dt>
            <dd>{{ item.value() }}<i>{{ t(item.unit) }}</i></dd>
          </div>
        </dl>
      </div>

      <div class="auth-brand-foot">
        <span class="auth-side-feat">{{ t("login.sideF1") }}</span>
        <span class="auth-side-feat">{{ t("login.sideF2") }}</span>
        <span class="auth-side-feat">{{ t("login.sideF3") }}</span>
      </div>
    </aside>

    <section class="auth-form">
      <div class="auth-form-in">
        <button class="auth-back" type="button" @click="continueAsGuest">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
          {{ t("login.back") }}
        </button>

        <p class="kicker">{{ t("login.kicker") }}</p>
        <h1>{{ t("login.title") }}</h1>
        <p class="auth-sub">{{ t("login.sub") }}</p>

        <form class="auth-fields" @submit.prevent="submit">
          <div class="auth-field" :class="{ invalid: errorUser }">
            <label for="login-username">{{ t("login.username") }}</label>
            <input
              id="login-username"
              v-model="username"
              type="text"
              autocomplete="username"
              :placeholder="t('login.username')"
              @input="errorUser = ''"
            >
            <p v-if="errorUser" class="auth-error">{{ errorUser }}</p>
          </div>

          <div class="auth-field" :class="{ invalid: errorPass }">
            <label for="login-password">{{ t("login.password") }}</label>
            <input
              id="login-password"
              v-model="password"
              type="password"
              autocomplete="current-password"
              :placeholder="t('login.password')"
              @input="errorPass = ''"
            >
            <p v-if="errorPass" class="auth-error">{{ errorPass }}</p>
          </div>

          <div class="auth-row">
            <label class="check">
              <input v-model="remember" type="checkbox">
              {{ t("login.remember") }}
            </label>
          </div>

          <button class="btn-submit" type="submit" :disabled="loading">
            {{ loading ? t("login.submitting") : t("login.submit") }}
          </button>
        </form>

        <button class="auth-guest" type="button" @click="continueAsGuest">{{ t("login.guest") }}</button>
        <p class="auth-demo">{{ t("login.demoHint") }}</p>
      </div>
    </section>
  </div>
</template>
