<script setup>
import { useApp } from "../stores/app.js";

const app = useApp();
const { state } = app;
</script>

<template>
  <Transition name="toast">
    <button
      v-if="state.toast.open"
      :key="state.toast.id"
      class="toast"
      :class="`toast-${state.toast.type}`"
      type="button"
      role="alert"
      @click="app.dismissToast()"
    >
      <span class="toast-icon" aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"
          stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 8v5" />
          <path d="M12 16.5h.01" />
        </svg>
      </span>
      <span class="toast-text">{{ state.toast.message }}</span>
    </button>
  </Transition>
</template>
