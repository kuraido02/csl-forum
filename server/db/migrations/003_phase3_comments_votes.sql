-- CSL Forum, migration 003: Phase 3 (comments and votes)
-- Run ONCE per database, after 002. Take a fresh dump first.

USE csl_forum;

-- 1. Comments (and replies, through parent_id)
CREATE TABLE IF NOT EXISTS comments (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id            BIGINT UNSIGNED NOT NULL,
  user_id            BIGINT UNSIGNED NOT NULL,
  parent_id          BIGINT UNSIGNED NULL,
  depth              TINYINT UNSIGNED NOT NULL DEFAULT 1,
  body               VARCHAR(2000) NOT NULL,
  created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at         TIMESTAMP NULL DEFAULT NULL,
  deleted_by_user_id BIGINT UNSIGNED NULL,
  deleted_by_role    ENUM('author', 'moderator', 'admin') NULL,
  deleted_reason     VARCHAR(500) NULL,
  PRIMARY KEY (id),
  KEY idx_comments_post_created (post_id, created_at),
  KEY idx_comments_parent (parent_id),
  KEY idx_comments_user_created (user_id, created_at),
  CONSTRAINT fk_comments_post    FOREIGN KEY (post_id)            REFERENCES posts (id)    ON DELETE RESTRICT,
  CONSTRAINT fk_comments_user    FOREIGN KEY (user_id)            REFERENCES users (id)    ON DELETE RESTRICT,
  CONSTRAINT fk_comments_parent  FOREIGN KEY (parent_id)          REFERENCES comments (id) ON DELETE RESTRICT,
  CONSTRAINT fk_comments_deleter FOREIGN KEY (deleted_by_user_id) REFERENCES users (id)    ON DELETE RESTRICT,
  CONSTRAINT chk_comments_depth  CHECK (depth BETWEEN 1 AND 6)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 2. Votes on posts (one row per user per post)
CREATE TABLE IF NOT EXISTS post_votes (
  user_id    BIGINT UNSIGNED NOT NULL,
  post_id    BIGINT UNSIGNED NOT NULL,
  value      TINYINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, post_id),
  KEY idx_post_votes_post (post_id),
  CONSTRAINT fk_post_votes_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_post_votes_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE RESTRICT,
  CONSTRAINT chk_post_votes_value CHECK (value IN (1, -1))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 3. Votes on comments (one row per user per comment)
CREATE TABLE IF NOT EXISTS comment_votes (
  user_id    BIGINT UNSIGNED NOT NULL,
  comment_id BIGINT UNSIGNED NOT NULL,
  value      TINYINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, comment_id),
  KEY idx_comment_votes_comment (comment_id),
  CONSTRAINT fk_comment_votes_user    FOREIGN KEY (user_id)    REFERENCES users (id)    ON DELETE RESTRICT,
  CONSTRAINT fk_comment_votes_comment FOREIGN KEY (comment_id) REFERENCES comments (id) ON DELETE RESTRICT,
  CONSTRAINT chk_comment_votes_value CHECK (value IN (1, -1))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
