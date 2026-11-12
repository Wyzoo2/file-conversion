"use strict";

// 解包「Markdown + 图片」的 zip：把内容解到临时目录，返回 md 路径。
// 这样 md 里的相对图片引用能随转换一起进去（pandoc / HTML 内联都按 sourceDir 找图）。

const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { openZipEntries, readZipEntryToFile } = require("../core/zip-util.js");

// 只接受包内相对路径，拒绝绝对路径、盘符与 ..
function safeRelative(entryName) {
  const normalized = String(entryName || "").replace(/\\/g, "/");
  if (!normalized || normalized.endsWith("/")) return null;
  if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized)) return null;
  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) return null;
  return segments.join(path.sep);
}

/**
 * 解析 zip 里的 Markdown 包。
 * @param {string} zipPath
 * @returns {Promise<{ dir: string, markdownPath: string, markdowns: string[] } | null>}
 *   不含 .md 时返回 null（调用方按图片 zip 处理），失败时抛出。
 */
async function extractMarkdownPackage(zipPath) {
  const zipfile = await openZipEntries(zipPath);
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "flyingmouse-mdpack-"));
  const markdowns = [];
  try {
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        try { zipfile.close(); } catch {}
        reject(error);
      };
      zipfile.on("error", fail);
      zipfile.on("end", () => {
        if (settled) return;
        settled = true;
        resolve();
      });
      zipfile.on("entry", (entry) => {
        const relative = safeRelative(entry.fileName);
        if (!relative) {
          zipfile.readEntry();
          return;
        }
        const target = path.join(dir, relative);
        (async () => {
          await fsp.mkdir(path.dirname(target), { recursive: true });
          await readZipEntryToFile(zipfile, entry, target);
          if (/\.(?:md|markdown)$/i.test(relative)) markdowns.push(target);
        })().then(() => {
          if (!settled) zipfile.readEntry();
        }, fail);
      });
      zipfile.readEntry();
    });

    if (!markdowns.length) {
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
      return null;
    }
    // 优先取层级最浅的 md（根目录的说明.md，而不是子目录里的笔记）
    markdowns.sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.length - b.length);
    return { dir, markdownPath: markdowns[0], markdowns };
  } catch (error) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

module.exports = { extractMarkdownPackage };
