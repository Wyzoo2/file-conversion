<script setup>
import { onMounted } from "vue";
import { useApp } from "./stores/app.js";
import TopBar from "./components/TopBar.vue";
import WorkflowSteps from "./components/WorkflowSteps.vue";
import DropPanel from "./components/DropPanel.vue";
import ControlPanel from "./components/ControlPanel.vue";
import FormatMatrix from "./components/FormatMatrix.vue";
import PreviewDrawer from "./components/PreviewDrawer.vue";
import SponsorWidget from "./components/SponsorWidget.vue";

const app = useApp();
const { t, state } = app;

onMounted(() => {
  void app.initialize();
});
</script>

<template>
  <main class="shell">
    <section class="workspace" :aria-label="t('workspace.aria')">
      <TopBar />
      <WorkflowSteps />
      <div class="converter-grid">
        <DropPanel />
        <ControlPanel />
      </div>
      <FormatMatrix v-if="state.capabilities" />
    </section>
  </main>

  <PreviewDrawer />
  <SponsorWidget />
</template>
