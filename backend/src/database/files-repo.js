"use strict";

// 文件索引：谁、什么时候、转了什么、存在 MinIO 的哪个键下。
// 只操作元数据；对象本体的读写由 storage/minio.js 负责。

const { query } = require("./index.js");

/** 写入一条记录（转换完成后调用）。 */
async function insertFile(record) {
  await query(
    `INSERT INTO files
       (id, user_id, username, bucket, object_key, name, ext, mime_type, size_bytes,
        source_name, source_ext, target_ext, kind, sha256)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.userId || "shared",
      record.username || null,
      record.bucket,
      record.objectKey,
      record.name,
      record.ext || null,
      record.mimeType || null,
      Number(record.sizeBytes) || 0,
      record.sourceName || null,
      record.sourceExt || null,
      record.targetExt || null,
      record.kind || "file",
      record.sha256 || null
    ]
  );
}

/** 转义 LIKE 通配符，避免用户输入 % _ 变成通配。 */
function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * 分页列出某账号的文件（未删除，新的在前）。
 * @param {string} userId
 * @param {{ page?: number, pageSize?: number, query?: string }} [options]
 */
async function listFiles(userId, { page = 1, pageSize = 20, query: keyword = "" } = {}) {
  const safePageSize = Math.min(Math.max(Number(pageSize) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safePageSize;
  const term = String(keyword || "").trim();

  const where = ["f.user_id = ?", "f.deleted_at IS NULL"];
  const params = [userId];
  if (term) {
    const like = `%${escapeLike(term)}%`;
    where.push("(f.name LIKE ? ESCAPE '\\\\' OR f.source_name LIKE ? ESCAPE '\\\\')");
    params.push(like, like);
  }
  const whereSql = where.join(" AND ");

  const rows = await query(
    `SELECT f.id, f.name, f.ext, f.mime_type, f.size_bytes, f.source_name, f.source_ext,
            f.target_ext, f.kind, f.created_at,
            COALESCE(u.username, f.username) AS username
       FROM files f
       LEFT JOIN users u ON u.id = f.user_id
      WHERE ${whereSql}
      ORDER BY f.created_at DESC
      LIMIT ? OFFSET ?`,
    [...params, String(safePageSize), String(offset)]
  );

  const totalRows = await query(
    `SELECT COUNT(*) AS total, COALESCE(SUM(f.size_bytes), 0) AS used FROM files f WHERE ${whereSql}`,
    params
  );
  const total = Number(totalRows?.[0]?.total || 0);

  return {
    total,
    usedBytes: Number(totalRows?.[0]?.used || 0),
    page: safePage,
    pageSize: safePageSize,
    totalPages: Math.max(1, Math.ceil(total / safePageSize)),
    query: term,
    items: rows
  };
}

/** 取单条；必须属于该账号，避免越权下载。 */
async function findFile(userId, id) {
  const rows = await query(
    `SELECT * FROM files WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1`,
    [id, userId]
  );
  return rows?.[0] || null;
}

/** 硬删除：直接从库里移除（调用方负责先删对象）。 */
async function hardDelete(userId, id) {
  const result = await query("DELETE FROM files WHERE id = ? AND user_id = ?", [id, userId]);
  return result?.affectedRows ?? 0;
}

/** 过期文件（超过 retainDays 天），用于定时清理。 */
async function findExpired(retainDays, limit = 200) {
  return query(
    `SELECT id, user_id, object_key, name, created_at
       FROM files
      WHERE deleted_at IS NULL
        AND created_at < (NOW() - INTERVAL ? DAY)
      ORDER BY created_at ASC
      LIMIT ?`,
    [String(retainDays), String(limit)]
  );
}

/** 按 ID 硬删除（清理任务用）。 */
async function deleteById(id) {
  await query("DELETE FROM files WHERE id = ?", [id]);
}

/** 该账号已用空间（字节）。 */
async function usedBytes(userId) {
  const rows = await query(
    "SELECT COALESCE(SUM(size_bytes), 0) AS used FROM files WHERE user_id = ? AND deleted_at IS NULL",
    [userId]
  );
  return Number(rows?.[0]?.used || 0);
}

module.exports = { insertFile, listFiles, findFile, hardDelete, findExpired, deleteById, usedBytes };
