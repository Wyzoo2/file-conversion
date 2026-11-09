"use strict";

// 读取项目根的 .env（可选），让配置不用每次开终端都 export。
// 优先级：真实环境变量 > .env 文件。文件不存在时静默跳过。

const fs = require("node:fs");
const path = require("node:path");

// backend/src/core -> 项目根
const PROJECT_ROOT = path.join(__dirname, "..", "..", "..");

function parseLine(line) {
  const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
  if (!match) return null;
  let value = match[2].trim();
  if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  return { key: match[1], value };
}

/**
 * @param {{ file?: string, override?: boolean }} [options]
 * @returns {{ loaded: boolean, file: string, keys: string[] }}
 */
function loadEnvFile({ file = path.join(PROJECT_ROOT, ".env"), override = false } = {}) {
  const result = { loaded: false, file, keys: [] };
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return result;
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const entry = parseLine(line);
    if (!entry) continue;
    if (!override && process.env[entry.key] !== undefined) continue;
    process.env[entry.key] = entry.value;
    result.keys.push(entry.key);
  }

  result.loaded = result.keys.length > 0;
  return result;
}

module.exports = { loadEnvFile, PROJECT_ROOT };
