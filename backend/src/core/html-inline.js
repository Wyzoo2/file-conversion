"use strict";

// 把 HTML 里引用的本地图片内联成 data: URI，输出自包含的单文件 HTML。
// 用于：LibreOffice 的 html 导出（图片是同级文件）、Markdown 转 HTML（图片在 sourceDir）。

const fsp = require("node:fs/promises");
const path = require("node:path");

const IMAGE_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".tif": "image/tiff",
  ".tiff": "image/tiff"
};

/**
 * @param {string} html
 * @param {string} baseDir 相对 src 的解析基准目录
 * @returns {Promise<{ html: string, count: number }>}
 */
async function inlineLocalImages(html, baseDir) {
  if (!baseDir) return { html, count: 0 };
  const tags = html.match(/<img\b[^>]*>/gi) || [];
  let count = 0;
  for (const tag of tags) {
    const match = /\bsrc\s*=\s*(["'])(.*?)\1/i.exec(tag);
    if (!match) continue;
    const source = match[2].trim();
    if (!source || /^(?:data:|https?:|mailto:|\/\/)/i.test(source)) continue;
    let candidate;
    try {
      candidate = path.resolve(baseDir, decodeURIComponent(source.split("#")[0].split("?")[0]));
    } catch {
      continue;
    }
    const relative = path.relative(baseDir, candidate);
    if (relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) continue;
    const mime = IMAGE_MIME[path.extname(candidate).toLowerCase()];
    if (!mime) continue;
    const buffer = await fsp.readFile(candidate).catch(() => null);
    if (!buffer) continue;
    const replacement = tag.replace(match[0], `src="data:${mime};base64,${buffer.toString("base64")}"`);
    html = html.split(tag).join(replacement);
    count += 1;
  }
  return { html, count };
}

module.exports = { inlineLocalImages, IMAGE_MIME };
