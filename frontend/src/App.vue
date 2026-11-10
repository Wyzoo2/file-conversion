<script setup>
import { onMounted } from "vue";
import { useApp } from "./stores/app.js";
import SiteHeader from "./components/SiteHeader.vue";
import IntroPanel from "./components/IntroPanel.vue";
import DropPanel from "./components/DropPanel.vue";
import ControlPanel from "./components/ControlPanel.vue";
import FormatMatrix from "./components/FormatMatrix.vue";
import StepsBand from "./components/StepsBand.vue";
import SiteFooter from "./components/SiteFooter.vue";
import PreviewDrawer from "./components/PreviewDrawer.vue";
import ToastHost from "./components/ToastHost.vue";
import LoginView from "./components/LoginView.vue";
import LibraryView from "./components/LibraryView.vue";
import BootScreen from "./components/BootScreen.vue";

const app = useApp();
const { state, t } = app;

onMounted(() => {
  void app.initialize();
});
</script>

<template>
  <!-- 强制登录：鉴权状态未知时先显示检查页，绝不提前渲染工作台 -->
  <ToastHost />
  <BootScreen v-if="!state.auth.ready" />
  <LoginView v-else-if="state.auth.view === 'login'" />

  <template v-else-if="state.route === 'files'">
    <SiteHeader />
    <LibraryView />
    <SiteFooter />
  </template>

  <template v-else>
    <SiteHeader />

    <main>
      <IntroPanel />

      <section id="workspace" class="wrap sec">
        <div class="panel">
          <header class="panel-head-main">
            <div class="panel-title">
              <p class="kicker">{{ t("workspace.kicker") }}</p>
              <h2>{{ t("workspace.title") }}</h2>
              <small>{{ t("workspace.sub") }}</small>
            </div>
            <div class="panel-actions">
              <span class="tag tag-neutral">{{ t("workspace.queue", { count: state.files.length }) }}</span>
              <button class="mini-btn" type="button" @click="app.openLibrary()">{{ t("nav.files") }}</button>
              <button
                class="mini-btn"
                type="button"
                :disabled="!state.files.length || state.isConverting"
                @click="app.clearFiles()"
              >{{ t("action.clear") }}</button>
            </div>
          </header>

          <div class="workspace-grid">
            <div class="ws-main">
              <DropPanel />
            </div>
            <ControlPanel />
          </div>
        </div>
      </section>

      <section id="formats" class="wrap sec">
        <FormatMatrix />
      </section>

      <StepsBand />
    </main>

    <SiteFooter />
    <PreviewDrawer />
  </template>
</template>
