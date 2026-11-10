"use strict";

// 保存转换结果：MinIO 存文件本体，MySQL 存索引。
//
// 约束：
//   - 不阻塞转换结果返回的语义：上传失败只影响「是否已保存」，不影响转换本身
//   - 配额按账号统计，超限时不保存，并在响应里标记保存失败原因
//   - 记录归属取门户 JWT 的 sub / uname；共享令牌记为 shared

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const minio = require("./minio.js");
const database = require("../database/index.js");
const filesRepo = require("../database/files-repo.js");
const usersRepo = require("../database/users-repo.js");

const DEFAULT_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;

function quotaBytes() {
  const value = Number(process.env.FLYINGMOUSE_STORAGE_QUOTA_BYTES);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_QUOTA_BYTES;
}

function savingEnabled() {
  return minio.s3Enabled() && database.dbConfigured();
}

function identityOf(req) {
  const claims = req.portalClaims;
  if (claims) {
    return {
      userId: claims.sub ?? "shared",
      username: claims.uname ?? claims.username ?? null,
      role: claims.role ?? null,
      userType: claims.ut ?? claims.user_type ?? null
    };
  }
  return { userId: "shared", username: null, role: "shared", userType: null };
}

async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    fs.createReadStream(filePath)
      .on("error", reject)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolve(hash.digest("hex")));
  });
}

/**
 * 保存一次转换的结果文件。
 * @returns {Promise<{saved: boolean, fileId?: string, reason?: string}>}
 */
async function saveConversionResult(req, {
  filePath,
  name,
  mimeType,
  sourceName,
  sourceExt,
  targetExt,
  kind = "file",
  sizeBytes
}) {
  if (!savingEnabled()) return { saved: false, reason: "STORAGE_DISABLED" };

  const identity = identityOf(req);
  try {
    const used = await filesRepo.usedBytes(identity.userId);
    const size = Number(sizeBytes ?? fs.statSync(filePath).size) || 0;
    if (used + size > quotaBytes()) {
      return { saved: false, reason: "QUOTA_EXCEEDED" };
    }

    const fileId = crypto.randomUUID();
    const key = minio.objectKey({ userId: identity.userId, fileId, name });
    await minio.putObject({
      key,
      body: fs.createReadStream(filePath),
      contentType: mimeType || "application/octet-stream"
    });

    try {
      // 先确保用户行存在，files.user_id 才有外键可指。
      await usersRepo.ensureUser({
        id: identity.userId,
        username: identity.username,
        role: identity.role,
        userType: identity.userType
      });
      await filesRepo.insertFile({
        id: fileId,
        userId: identity.userId,
        username: identity.username,
        bucket: minio.bucket(),
        objectKey: key,
        name,
        ext: path.extname(name).replace(/^\./, "").toLowerCase() || targetExt || null,
        mimeType,
        sizeBytes: size,
        sourceName,
        sourceExt,
        targetExt,
        kind,
        sha256: await sha256File(filePath)
      });
    } catch (error) {
      // 索引写不进去就把对象删掉，避免留下无法管理的孤儿文件。
      await minio.removeObject(key).catch(() => {});
      throw error;
    }

    return { saved: true, fileId };
  } catch (error) {
    return { saved: false, reason: error?.code || "SAVE_FAILED" };
  }
}

module.exports = { saveConversionResult, savingEnabled, quotaBytes };
