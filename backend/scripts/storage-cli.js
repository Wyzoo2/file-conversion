#!/usr/bin/env node
"use strict";

// 直接从命令行管理 MinIO 里的对象（不需要控制台，也不需要装 mc）。
//
//   node backend/scripts/storage-cli.js ls [前缀]
//   node backend/scripts/storage-cli.js url <对象键>         生成临时下载地址
//   node backend/scripts/storage-cli.js put <本地文件> [键]
//   node backend/scripts/storage-cli.js get <对象键> <本地文件>
//   node backend/scripts/storage-cli.js rm <对象键>
//
// 连接信息取自 .env / .env.local（与后端同一套配置）。

const fs = require("node:fs");
const path = require("node:path");
const {
  ListObjectsV2Command, PutObjectCommand, GetObjectCommand, DeleteObjectCommand
} = require("@aws-sdk/client-s3");

require("../src/core/env.js").loadEnvFile();

const minio = require("../src/storage/minio.js");

const client = new (require("@aws-sdk/client-s3").S3Client)({
  endpoint: minio.endpoint(),
  region: process.env.FLYINGMOUSE_S3_REGION || "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.FLYINGMOUSE_S3_ACCESS_KEY,
    secretAccessKey: process.env.FLYINGMOUSE_S3_SECRET_KEY
  }
});

const Bucket = minio.bucket();

function human(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

async function ls(prefix) {
  let token;
  let count = 0;
  do {
    const page = await client.send(new ListObjectsV2Command({
      Bucket, Prefix: prefix, ContinuationToken: token, MaxKeys: 1000
    }));
    for (const item of page.Contents || []) {
      const when = item.LastModified ? item.LastModified.toISOString().slice(0, 19).replace("T", " ") : "-";
      console.log(`${when}  ${String(human(item.Size)).padStart(9)}  ${item.Key}`);
      count += 1;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  console.log(`\n共 ${count} 个对象（bucket=${Bucket}，前缀=${prefix === "" ? "(整个桶)" : prefix}）`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!process.env.FLYINGMOUSE_S3_ACCESS_KEY || !process.env.FLYINGMOUSE_S3_SECRET_KEY) {
    console.error("缺少 FLYINGMOUSE_S3_ACCESS_KEY / FLYINGMOUSE_S3_SECRET_KEY（见 .env.local）");
    process.exitCode = 1;
    return;
  }

  if (command === "ls") return ls(args[0] === undefined ? `${minio.prefix()}/` : (args[0] === "/" ? "" : args[0]));
  if (command === "url") {
    console.log(await minio.signedDownloadUrl(args[0], { expiresIn: 600 }));
    return;
  }
  if (command === "put") {
    const local = args[0];
    const key = args[1] || minio.objectKey({ userId: "manual", fileId: Date.now().toString(36), name: path.basename(local) });
    await client.send(new PutObjectCommand({ Bucket, Key: key, Body: fs.createReadStream(local) }));
    console.log("已上传:", key);
    return;
  }
  if (command === "get") {
    const result = await client.send(new GetObjectCommand({ Bucket, Key: args[0] }));
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(args[1]);
      result.Body.pipe(out).on("finish", resolve).on("error", reject);
    });
    console.log("已保存:", args[1]);
    return;
  }
  if (command === "rm") {
    await client.send(new DeleteObjectCommand({ Bucket, Key: args[0] }));
    console.log("已删除:", args[0]);
    return;
  }

  console.error("用法: ls [前缀] | url <键> | put <本地文件> [键] | get <键> <本地文件> | rm <键>");
  process.exitCode = 1;
}

main().catch((error) => {
  console.error("失败:", error.name, error.message?.slice(0, 200));
  process.exitCode = 1;
});
