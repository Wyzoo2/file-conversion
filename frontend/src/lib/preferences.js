const STORAGE_KEY = "flyingmouse.preferences.v1";
const aliases = new Map([
  ["jpeg", "jpg"],
  ["jfif", "jpg"],
  ["jpe", "jpg"],
  ["markdown", "md"],
  ["htm", "html"],
  ["tif", "tiff"]
]);

export function normalizeExtension(value) {
  const extension = String(value || "").trim().toLowerCase().replace(/^\./, "");
  return aliases.get(extension) || extension;
}

export function readPreferences() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function writePreferences(preferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences || {}));
    return true;
  } catch {
    return false;
  }
}

export function rememberTarget(preferences, extensions, target) {
  const next = { ...(preferences || {}) };
  const normalizedTarget = normalizeExtension(target);
  const normalizedExtensions = [...new Set((extensions || []).map(normalizeExtension).filter(Boolean))];
  if (!normalizedTarget || normalizedExtensions.length === 0) return next;
  for (const extension of normalizedExtensions) next[extension] = normalizedTarget;
  return next;
}

export function preferredTarget(preferences, extensions, availableTargets) {
  const values = preferences && typeof preferences === "object" ? preferences : {};
  const normalizedExtensions = [...new Set((extensions || []).map(normalizeExtension).filter(Boolean))];
  if (normalizedExtensions.length === 0) return null;
  const remembered = normalizedExtensions.map((extension) => values[extension]);
  if (remembered.some((target) => !target)) return null;
  if (!remembered.every((target) => target === remembered[0])) return null;
  const available = new Set((availableTargets || []).map((target) => String(target).toLowerCase()));
  return available.has(remembered[0]) ? remembered[0] : null;
}
