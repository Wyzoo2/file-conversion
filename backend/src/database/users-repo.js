"use strict";

// 用户表：门户账号在本地的镜像。
// 登录成功后写入；后续请求按节流更新 last_seen_at。

const { query } = require("./index.js");

// 同一个用户两次 touch 的最小间隔（毫秒），避免每个请求都写库。
const TOUCH_INTERVAL_MS = 10 * 60 * 1000;
const touched = new Map();

function clientIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const raw = forwarded || req.ip || req.socket?.remoteAddress || "";
  return raw.replace(/^::ffff:/, "").slice(0, 64) || null;
}

/**
 * 记录一次登录（首次插入，之后累加 login_count）。
 * @param {object} user 门户返回的 user：{ id, username, role, status, user_type, enterprise_id, enterprise_role }
 * @param {import("express").Request} [req]
 */
async function recordLogin(user, req) {
  if (!user?.id) return;
  await query(
    `INSERT INTO users
       (id, username, role, user_type, status, enterprise_id, enterprise_role, last_ip, login_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE
       username        = VALUES(username),
       role            = VALUES(role),
       user_type       = VALUES(user_type),
       status          = VALUES(status),
       enterprise_id   = VALUES(enterprise_id),
       enterprise_role = VALUES(enterprise_role),
       last_login_at   = CURRENT_TIMESTAMP(3),
       last_seen_at    = CURRENT_TIMESTAMP(3),
       last_ip         = VALUES(last_ip),
       login_count     = login_count + 1`,
    [
      user.id,
      user.username || null,
      user.role || null,
      user.user_type ?? null,
      user.status ?? null,
      user.enterprise_id || null,
      user.enterprise_role || null,
      req ? clientIp(req) : null
    ]
  );
  touched.set(user.id, Date.now());
}

/**
 * 用 JWT claims 兜底记录 / 刷新（会话已存在、直接访问接口的场景）。
 * 节流：同一用户 10 分钟内只写一次。
 */
async function touchFromClaims(claims, req) {
  const id = claims?.sub;
  if (!id) return;
  const last = touched.get(id) || 0;
  if (Date.now() - last < TOUCH_INTERVAL_MS) return;
  touched.set(id, Date.now());
  try {
    await query(
      `INSERT INTO users (id, username, role, user_type, last_ip, login_count)
       VALUES (?, ?, ?, ?, ?, 0)
       ON DUPLICATE KEY UPDATE
         username     = VALUES(username),
         role         = VALUES(role),
         last_seen_at = CURRENT_TIMESTAMP(3)`,
      [
        id,
        claims.uname ?? claims.username ?? null,
        claims.role ?? null,
        claims.ut ?? claims.user_type ?? null,
        req ? clientIp(req) : null
      ]
    );
  } catch {
    // 用户表写入失败不影响鉴权与转换。
  }
}

/**
 * 确保用户存在（不累加登录次数）。保存文件前调用，保证外键能对上。
 */
async function ensureUser({ id, username, role, userType }) {
  if (!id) return;
  await query(
    `INSERT INTO users (id, username, role, user_type, login_count)
     VALUES (?, ?, ?, ?, 0)
     ON DUPLICATE KEY UPDATE
       username = COALESCE(VALUES(username), username),
       role     = COALESCE(VALUES(role), role)`,
    [id, username || null, role || null, userType ?? null]
  );
}

async function findUser(id) {
  const rows = await query("SELECT * FROM users WHERE id = ? LIMIT 1", [id]);
  return rows?.[0] || null;
}

async function listUsers({ limit = 50, offset = 0 } = {}) {
  const rows = await query(
    `SELECT id, username, role, user_type, status, login_count,
            first_login_at, last_login_at, last_seen_at, last_ip
       FROM users ORDER BY last_seen_at DESC LIMIT ? OFFSET ?`,
    [String(limit), String(offset)]
  );
  const countRows = await query("SELECT COUNT(*) AS total FROM users");
  return { total: Number(countRows?.[0]?.total || 0), items: rows };
}

module.exports = { recordLogin, touchFromClaims, ensureUser, findUser, listUsers };
