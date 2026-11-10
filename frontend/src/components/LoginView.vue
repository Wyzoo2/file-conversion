<script setup>
import { computed, ref } from "vue";
import { useApp } from "../stores/app.js";
import BrandMark from "./BrandMark.vue";

const app = useApp();
const { state, t, inputFormatCount, targetFormatCount, enginesReady, enginesTotal } = app;

const username = ref("");
const password = ref("");
const remember = ref(true);
const showPassword = ref(false);
const errorUser = ref("");
const errorPass = ref("");

const sideChips = ["docx → pdf", "xlsx → csv", "pdf → png", "md → docx", "png → ico"];

const stats = [
  { label: "intro.statInputs", value: () => inputFormatCount.value, unit: "intro.unitCount" },
  { label: "intro.statTargets", value: () => targetFormatCount.value, unit: "intro.unitCount" },
  { label: "intro.statEngines", value: () => `${enginesReady.value}/${enginesTotal}`, unit: "intro.unitEngine" }
];

const busy = computed(() => state.auth.pending);
// 未登录时拿不到能力数据，指标区先隐藏（避免显示 0）
const showStats = computed(() => Boolean(state.capabilities));
const canLeave = computed(() => !state.auth.portal);

async function submit() {
  if (busy.value) return;
  errorUser.value = username.value.trim() ? "" : t("login.errorUser");
  errorPass.value = password.value ? "" : t("login.errorPass");
  if (errorUser.value || errorPass.value) return;
  await app.submitLogin(username.value.trim(), password.value, { remember: remember.value });
}

function continueAsGuest() {
  app.closeLogin();
}
</script>

<template>
  <div class="auth">
    <aside class="auth-brand">
      <div class="auth-brand-top">
        <span class="brand-mark" aria-hidden="true">
          <BrandMark :size="18" />
        </span>
        <div>
          <b>{{ t("login.brand") }}</b>
          <small>Cloud Convert</small>
        </div>
      </div>

      <div class="auth-brand-mid">
        <h2>{{ t("login.sideT1") }}</h2>
        <p>{{ t("login.sideD") }}</p>

        <ul class="auth-chips">
          <li v-for="chip in sideChips" :key="chip" class="auth-chip">{{ chip }}</li>
        </ul>

        <div class="glass auth-ability">
          <h3>{{ t("login.abilityTitle") }}</h3>
          <div class="g-rows">
            <div class="g-row">
              <span>{{ t("login.sideF1") }}</span>
              <b><i class="dot"></i>{{ t("login.abilityOn") }}</b>
            </div>
            <div class="g-row">
              <span>{{ t("login.sideF2") }}</span>
              <b><i class="dot"></i>{{ t("login.abilityOn") }}</b>
            </div>
            <div class="g-row">
              <span>{{ t("login.sideF3") }}</span>
              <b><i class="dot"></i>{{ t("login.abilityOn") }}</b>
            </div>
            <div class="g-row">
              <span>{{ t("login.sideF4") }}</span>
              <b><i class="dot"></i>{{ t("login.abilityOn") }}</b>
            </div>
          </div>
        </div>

        <dl v-if="showStats" class="auth-stats">
          <div v-for="item in stats" :key="item.label">
            <dt>{{ t(item.label) }}</dt>
            <dd>{{ item.value() }}<i>{{ t(item.unit) }}</i></dd>
          </div>
        </dl>
      </div>

      <div class="auth-brand-foot">
        <span class="auth-side-feat">{{ t("login.footNote") }}</span>
      </div>
    </aside>

    <section class="auth-form">
      <div class="auth-form-in">
        <button v-if="canLeave" class="auth-back" type="button" @click="continueAsGuest">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
            stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
          {{ t("login.back") }}
        </button>

        <p class="kicker">{{ t("login.kicker") }}</p>
        <h1>{{ t("login.title") }}</h1>
        <p class="auth-sub">{{ t("login.sub") }}</p>

        <form v-if="state.auth.portal" class="auth-fields" @submit.prevent="submit">
          <div class="auth-field" :class="{ invalid: errorUser }">
            <label for="login-username">{{ t("login.username") }}</label>
            <input
              id="login-username"
              v-model="username"
              type="text"
              autocomplete="username"
              :placeholder="t('login.username')"
              :disabled="busy"
              @input="errorUser = ''"
            >
            <p v-if="errorUser" class="auth-error">{{ errorUser }}</p>
          </div>

          <div class="auth-field" :class="{ invalid: errorPass }">
            <label for="login-password">{{ t("login.password") }}</label>
            <div class="auth-input">
              <input
                id="login-password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                :placeholder="t('login.password')"
                :disabled="busy"
                @input="errorPass = ''"
              >
              <button
                class="auth-eye"
                type="button"
                :aria-label="showPassword ? t('login.hidePassword') : t('login.showPassword')"
                :title="showPassword ? t('login.hidePassword') : t('login.showPassword')"
                :aria-pressed="String(showPassword)"
                @click="showPassword = !showPassword"
              >
                <svg v-if="!showPassword" width="17" height="17" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
                  <circle cx="12" cy="12" r="3.2" />
                </svg>
                <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 4l16 16" />
                  <path d="M9.9 5.8A9.9 9.9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.2 3.9" />
                  <path d="M6.2 7.8A16.7 16.7 0 0 0 2.5 12S6 18.5 12 18.5c1.2 0 2.3-.2 3.3-.6" />
                  <path d="M9.9 9.9a3.2 3.2 0 0 0 4.2 4.2" />
                </svg>
              </button>
            </div>
            <p v-if="errorPass" class="auth-error">{{ errorPass }}</p>
          </div>

          <div class="auth-row">
            <label class="check">
              <input v-model="remember" type="checkbox" :disabled="busy">
              {{ t("login.remember") }}
            </label>
          </div>

          <button class="btn-submit" type="submit" :disabled="busy">
            {{ busy ? t("login.submitting") : t("login.submit") }}
          </button>
        </form>

        <!-- 后端未启用门户登录时，没有可提交的表单，直接进入工作台 -->
        <button v-else class="btn-submit" type="button" @click="continueAsGuest">{{ t("login.guest") }}</button>

        <button v-if="canLeave && state.auth.portal" class="auth-guest" type="button" @click="continueAsGuest">{{ t("login.guest") }}</button>
        <p v-if="!state.auth.portal" class="auth-demo">{{ t("login.demoHint") }}</p>
      </div>
    </section>
  </div>
</template>
