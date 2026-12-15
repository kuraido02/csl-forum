-- CSL Forum, migration 006: Phase 5 saved (bookmarked) posts and comments
-- Run ONCE per database, after 005. Take a fresh dump first.
-- It is safe to run a second time (IF NOT EXISTS), but there is no reason to.

USE csl_forum;

-- 1. Posts a user saved (one row per user per post: the primary key enforces it)
CREATE TABLE IF NOT EXISTS saved_posts (
  user_id    BIGINT UNSIGNED NOT NULL,
  post_id    BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, post_id),
  KEY idx_saved_posts_user_created (user_id, created_at),
  KEY idx_saved_posts_post (post_id),
  CONSTRAINT fk_saved_posts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_saved_posts_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 2. Comments a user saved (same idea)
CREATE TABLE IF NOT EXISTS saved_comments (
  user_id    BIGINT UNSIGNED NOT NULL,
  comment_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, comment_id),
  KEY idx_saved_comments_user_created (user_id, created_at),
  KEY idx_saved_comments_comment (comment_id),
  CONSTRAINT fk_saved_comments_user    FOREIGN KEY (user_id)    REFERENCES users (id)    ON DELETE RESTRICT,
  CONSTRAINT fk_saved_comments_comment FOREIGN KEY (comment_id) REFERENCES comments (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
