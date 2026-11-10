"use strict";

// 数据库连接层（MySQL）。
// 配置来自环境变量（真实环境变量 > .env.local > .env）：
//   FLYINGMOUSE_DB_HOST  默认 192.168.9.222
//   FLYINGMOUSE_DB_PORT  默认 3306
//   FLYINGMOUSE_DB_USER
//   FLYINGMOUSE_DB_PASSWORD
//   FLYINGMOUSE_DB_NAME  默认 file_conversion
//
// 数据库不可用时不影响转换本身：调用方捕获异常后退化为只存 MinIO 不建索引。

const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

let pool = null;
let schemaReady = false;

function dbConfigured() {
  return Boolean(process.env.FLYINGMOUSE_DB_USER);
}

function dbConfig() {
  return {
    host: process.env.FLYINGMOUSE_DB_HOST || "192.168.9.222",
    port: Number(process.env.FLYINGMOUSE_DB_PORT || 3306),
    user: process.env.FLYINGMOUSE_DB_USER,
    password: process.env.FLYINGMOUSE_DB_PASSWORD || "",
    database: process.env.FLYINGMOUSE_DB_NAME || "file_conversion",
    charset: "utf8mb4",
    waitForConnections: true,
    connectionLimit: Number(process.env.FLYINGMOUSE_DB_POOL || 5),
    connectTimeout: 8000
  };
}

function getPool() {
  if (!dbConfigured()) throw new Error("数据库未配置：缺少 FLYINGMOUSE_DB_USER");
  if (!pool) pool = mysql.createPool(dbConfig());
  return pool;
}

/** 建库 + 建表（幂等），启动时调用一次即可。 */
async function initSchema() {
  if (schemaReady) return;
  const config = dbConfig();

  // 先不带库名连一次，确保数据库存在（首次部署时库里还没有 file_conversion）。
  const bootstrap = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    connectTimeout: config.connectTimeout
  });
  try {
    await bootstrap.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await bootstrap.end().catch(() => {});
  }

  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  // 先去掉整行注释，再按分号切分，避免第一个语句被注释吞掉。
  const cleaned = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  const statements = cleaned
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean);
  for (const statement of statements) {
    await getPool().query(statement);
  }

  await ensureUserRelations();
  schemaReady = true;
}

/**
 * 保证 files.user_id 一定能对应到 users.id：
 *   1. 老数据里缺失的用户补登记
 *   2. 补一条 shared 虚拟用户（共享令牌模式）
 *   3. 补外键（已存在则跳过）
 */
async function ensureUserRelations() {
  await query(
    `INSERT INTO users (id, username, role, login_count)
     SELECT f.user_id, NULL, 'legacy', 0
       FROM (SELECT DISTINCT user_id FROM files) f
       LEFT JOIN users u ON u.id = f.user_id
      WHERE u.id IS NULL AND f.user_id IS NOT NULL`
  );
  await query(
    `INSERT IGNORE INTO users (id, username, role, login_count)
     VALUES ('shared', '共享令牌', 'shared', 0)`
  );

  const rows = await query(
    `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'files' AND CONSTRAINT_TYPE = 'FOREIGN KEY'`
  );
  if (!rows.length) {
    await query(
      `ALTER TABLE files
         ADD CONSTRAINT fk_files_user FOREIGN KEY (user_id) REFERENCES users (id)
         ON DELETE RESTRICT ON UPDATE CASCADE`
    );
  }
}

async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

async function health() {
  const rows = await query("SELECT 1 AS ok");
  return { ok: rows?.[0]?.ok === 1, ...dbConfig(), password: undefined };
}

module.exports = { dbConfigured, dbConfig, getPool, initSchema, query, health };
