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
import SponsorWidget from "./components/SponsorWidget.vue";
import LoginView from "./components/LoginView.vue";

const app = useApp();
const { state, t } = app;

onMounted(() => {
  void app.initialize();
});
</script>

<template>
  <LoginView v-if="state.auth.view === 'login'" />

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
    <SponsorWidget />
  </template>
</template>
