"use strict";

// 对象存储：MinIO（S3 协议）。
//
// 与已有的桶共存：所有对象放在 file-conversion/ 前缀下，不碰别人已有的 objects/ 内容。
// 可用环境变量覆盖（真实环境变量 > .env.local > .env）：
//   FLYINGMOUSE_S3_ENDPOINT   例如 http://192.168.9.104 或 http://112.4.135.254:19999
//   FLYINGMOUSE_S3_BUCKET     默认 cloud-files
//   FLYINGMOUSE_S3_ACCESS_KEY
//   FLYINGMOUSE_S3_SECRET_KEY
//   FLYINGMOUSE_S3_PREFIX     默认 file-conversion
//   FLYINGMOUSE_S3_REGION     默认 us-east-1（MinIO 不校验）
//   FLYINGMOUSE_S3_PUBLIC_ENDPOINT  可选：给浏览器用的对外地址（预签名下载用）

const fs = require("node:fs");
const {
  S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { NodeHttpHandler } = require("@smithy/node-http-handler");

const DEFAULT_ENDPOINT = "http://192.168.9.104";
const DEFAULT_BUCKET = "cloud-files";
const DEFAULT_PREFIX = "file-conversion";

let client = null;

function s3Enabled() {
  return Boolean(process.env.FLYINGMOUSE_S3_ACCESS_KEY && process.env.FLYINGMOUSE_S3_SECRET_KEY);
}

function endpoint() {
  return (process.env.FLYINGMOUSE_S3_ENDPOINT || DEFAULT_ENDPOINT).replace(/\/+$/, "");
}

function bucket() {
  return process.env.FLYINGMOUSE_S3_BUCKET || DEFAULT_BUCKET;
}

function prefix() {
  const raw = process.env.FLYINGMOUSE_S3_PREFIX;
  // 显式设为空字符串表示「对象直接放在桶根目录」。
  const value = raw === undefined ? DEFAULT_PREFIX : String(raw).trim();
  return value.replace(/^\/+|\/+$/g, "");
}

// 浏览器下载用的地址：内网部署时后端签名用的 endpoint 外网打不开，可单独指定。
function publicEndpoint() {
  return (process.env.FLYINGMOUSE_S3_PUBLIC_ENDPOINT || endpoint()).replace(/\/+$/, "");
}

function s3() {
  if (client) return client;
  client = new S3Client({
    endpoint: endpoint(),
    region: process.env.FLYINGMOUSE_S3_REGION || "us-east-1",
    forcePathStyle: true, // MinIO 必须用 path style
    credentials: {
      accessKeyId: process.env.FLYINGMOUSE_S3_ACCESS_KEY,
      secretAccessKey: process.env.FLYINGMOUSE_S3_SECRET_KEY
    },
    // 没有超时的话，MinIO 卡住时上传/下载会一直挂着
    requestHandler: new NodeHttpHandler({
      connectionTimeout: Number(process.env.FLYINGMOUSE_S3_CONNECT_TIMEOUT_MS || 5000),
      requestTimeout: Number(process.env.FLYINGMOUSE_S3_REQUEST_TIMEOUT_MS || 60000)
    }),
    maxAttempts: Number(process.env.FLYINGMOUSE_S3_MAX_ATTEMPTS || 3)
  });
  return client;
}

/** 对象键：<prefix>/<userId>/<yyyy>/<mm>/<fileId>/<安全文件名>；前缀为空时直接以 userId 开头。 */
function objectKey({ userId, fileId, name, date = new Date() }) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const safeName = String(name || "file").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 180);
  const parts = [prefix(), userId || "shared", String(year), month, fileId, safeName].filter(Boolean);
  return parts.join("/");
}

async function putObject({ key, body, contentType }) {
  await s3().send(new PutObjectCommand({
    Bucket: bucket(),
    Key: key,
    Body: body,
    ContentType: contentType || "application/octet-stream"
  }));
}

/** 把对象下载到本地文件；先写 .part 再改名，失败不会留下半截文件。 */
async function downloadToFile(key, target) {
  const result = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  const temp = `${target}.part`;
  try {
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(temp);
      result.Body.pipe(out)
        .on("finish", resolve)
        .on("error", reject);
    });
    await fs.promises.rename(temp, target);
  } catch (error) {
    await fs.promises.rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

async function removeObject(key) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

/**
 * 生成对象地址；默认 10 分钟有效。
 * @param {{ expiresIn?: number, downloadName?: string, inline?: boolean }} [options]
 *   inline=true 时返回 inline 处置方式（浏览器内预览），否则为附件下载。
 */
async function signedDownloadUrl(key, { expiresIn = 600, downloadName, inline = false } = {}) {
  const disposition = inline
    ? `inline${downloadName ? `; filename*=UTF-8''${encodeURIComponent(downloadName)}` : ""}`
    : (downloadName ? `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}` : undefined);
  const command = new GetObjectCommand({
    Bucket: bucket(),
    Key: key,
    ...(disposition ? { ResponseContentDisposition: disposition } : {})
  });
  const url = await getSignedUrl(s3(), command, { expiresIn });
  // MinIO 返回的签名基于后端 endpoint；需要给外网用户时替换主机部分。
  const target = publicEndpoint();
  if (target !== endpoint() && url.startsWith(endpoint())) {
    return target + url.slice(endpoint().length);
  }
  return url;
}

/**
 * 健康检查：用 ListObjectsV2 而不是 HeadBucket。
 * 经过 nginx 反代时 HeadBucket 对任意桶名都会返回 200（SPA 兜底），会误报可用。
 */
async function health() {
  await s3().send(new ListObjectsV2Command({ Bucket: bucket(), MaxKeys: 1 }));
  return { ok: true, endpoint: endpoint(), bucket: bucket(), prefix: prefix() };
}

module.exports = {
  s3Enabled,
  endpoint,
  publicEndpoint,
  bucket,
  prefix,
  objectKey,
  putObject,
  downloadToFile,
  removeObject,
  signedDownloadUrl,
  health
};
