import { ref } from "vue";

const STORAGE_KEY = "flyingmouse.theme.v1";
const VALID = ["system", "light", "dark"];
const media = window.matchMedia("(prefers-color-scheme: dark)");

export const themePreference = ref("system");

function readStored() {
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (VALID.includes(cached)) return cached;
  } catch {
    // A blocked browser store must not prevent theme changes.
  }
  return "system";
}

function apply() {
  const resolved = themePreference.value === "system"
    ? (media.matches ? "dark" : "light")
    : themePreference.value;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = themePreference.value;
}

export function initTheme() {
  themePreference.value = readStored();
  apply();
  media.addEventListener("change", () => {
    if (themePreference.value === "system") apply();
  });
}

export function setTheme(value) {
  themePreference.value = VALID.includes(value) ? value : "system";
  apply();
  try {
    localStorage.setItem(STORAGE_KEY, themePreference.value);
  } catch {
    // Persisting the theme is optional.
  }
  return themePreference.value;
}
