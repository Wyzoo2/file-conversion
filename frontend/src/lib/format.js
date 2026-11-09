export function extensionOf(name) {
  const parts = String(name || "").split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "";
}

export function formatSize(bytes) {
  const units = ["B", "KB", "MB", "GB"];
  let value = Number(bytes) || 0;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export const TEXT_ENCODING_SOURCES = /^(txt|md|markdown|html|htm|json|log|xml|yaml|yml|csv|tsv)$/;

export function usesTextEncoding(name, targetFormat) {
  return targetFormat === "epub" && TEXT_ENCODING_SOURCES.test(extensionOf(name));
}
