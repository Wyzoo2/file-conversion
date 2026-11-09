import { computed, ref } from "vue";
import { messages } from "./messages.js";

export const LANGUAGE_STORAGE_KEY = "flyingmouse.language.v1";

export function normalizeLanguage(value) {
  return String(value || "").toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
}

export const language = ref(readStoredLanguage());

function readStoredLanguage() {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === "zh-CN" || saved === "en-US") return saved;
  } catch {
    // A blocked localStorage must not prevent the application from loading.
  }
  return normalizeLanguage(navigator.language);
}

export function setLanguage(value, { persist = true } = {}) {
  language.value = normalizeLanguage(value);
  if (persist) {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language.value);
    } catch {
      // Language persistence is optional.
    }
  }
  document.documentElement.lang = language.value;
  return language.value;
}

export const isEnglish = computed(() => language.value === "en-US");

function interpolate(template, params) {
  return String(template).replace(/\{([A-Za-z0-9_]+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(params || {}, name) ? String(params[name]) : match
  ));
}

// 读取 language.value，保证在模板/计算属性里调用时会随语言切换重新求值。
export function t(key, params) {
  const table = messages[language.value] || messages["zh-CN"];
  const template = table[key] ?? messages["zh-CN"][key] ?? key;
  return interpolate(template, params);
}
