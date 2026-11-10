-- 云平台账号在本地的落库（登录后自动写入）
-- id 直接使用门户 JWT 的 sub，保证跨系统一致。

CREATE TABLE IF NOT EXISTS `users` (
  `id`              VARCHAR(64)  NOT NULL COMMENT '门户用户 sub',
  `username`        VARCHAR(128) DEFAULT NULL COMMENT '用户名',
  `role`            VARCHAR(32)  DEFAULT NULL COMMENT 'user / admin',
  `user_type`       TINYINT      DEFAULT NULL COMMENT '0 个人 · 1 企业员工',
  `status`          TINYINT      DEFAULT NULL COMMENT '0 正常 · 1 禁用',
  `enterprise_id`   VARCHAR(64)  DEFAULT NULL,
  `enterprise_role` VARCHAR(64)  DEFAULT NULL,
  `first_login_at`  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '首次登录',
  `last_login_at`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '最近登录',
  `last_seen_at`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '最近请求',
  `login_count`     INT          NOT NULL DEFAULT 1 COMMENT '登录次数',
  `last_ip`         VARCHAR(64)  DEFAULT NULL,
  `created_at`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_username` (`username`),
  KEY `idx_last_login` (`last_login_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 用户转换文件索引
-- 只存元数据，文件本体在 MinIO；删除为软删除，保留审计痕迹。

CREATE TABLE IF NOT EXISTS `files` (
  `id`           CHAR(36)     NOT NULL COMMENT '文件记录 ID（UUID）',
  `user_id`      VARCHAR(64)  NOT NULL COMMENT '门户用户 sub',
  `username`     VARCHAR(128) DEFAULT NULL COMMENT '门户用户名',
  `bucket`       VARCHAR(128) NOT NULL,
  `object_key`   VARCHAR(512) NOT NULL COMMENT 'MinIO 对象键',
  `name`         VARCHAR(255) NOT NULL COMMENT '保存后的文件名',
  `ext`          VARCHAR(16)  DEFAULT NULL,
  `mime_type`    VARCHAR(128) DEFAULT NULL,
  `size_bytes`   BIGINT       NOT NULL DEFAULT 0,
  `source_name`  VARCHAR(255) DEFAULT NULL COMMENT '原文件名',
  `source_ext`   VARCHAR(16)  DEFAULT NULL,
  `target_ext`   VARCHAR(16)  DEFAULT NULL,
  `kind`         VARCHAR(32)  NOT NULL DEFAULT 'file' COMMENT 'file / images-to-pdf / merge-pdfs',
  `sha256`       CHAR(64)     DEFAULT NULL,
  `created_at`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `deleted_at`   DATETIME(3)  DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_created` (`user_id`, `created_at`),
  KEY `idx_user_live` (`user_id`, `deleted_at`),
  CONSTRAINT `fk_files_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
