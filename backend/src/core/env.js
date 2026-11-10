"use strict";

// 读取配置文件的优先级：真实环境变量 > .env.local > .env。
// 文件都不存在时静默跳过。
//
//   .env        随仓库提交，只放非敏感项（地址、端口、桶名）
//   .env.local  本机私密配置（密钥、密码），已被 git 忽略

const fs = require("node:fs");
const path = require("node:path");

const PROJECT_ROOT = path.join(__dirname, "..", "..", "..");

function parseFile(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const entries = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    entries[match[1]] = value;
  }
  return entries;
}

/**
 * 加载 .env 与 .env.local。
 * @param {{ dir?: string, override?: boolean }} [options]
 */
function loadEnvFile({ dir = PROJECT_ROOT, override = false } = {}) {
  const files = [path.join(dir, ".env"), path.join(dir, ".env.local")];
  const merged = {};
  const loadedFiles = [];

  for (const file of files) {
    const entries = parseFile(file);
    if (!entries) continue;
    Object.assign(merged, entries);
    loadedFiles.push(path.basename(file));
  }

  const applied = [];
  for (const [key, value] of Object.entries(merged)) {
    if (!override && process.env[key] !== undefined) continue;
    process.env[key] = value;
    applied.push(key);
  }

  return {
    loaded: applied.length > 0,
    file: files[files.length - 1],
    files: loadedFiles,
    keys: applied
  };
}

module.exports = { loadEnvFile, PROJECT_ROOT };
