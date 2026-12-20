-- CSL Forum, migration 007: Phase 6 reports and blocked users
-- Run ONCE per database, after 006. Take a fresh dump first.
-- It is safe to run a second time (IF NOT EXISTS), but there is no reason to.

USE csl_forum;

-- 1. Reports. One row per person per report.
--    post_id is ALWAYS filled: for a comment report it is the post the comment is under.
--    department_id is copied from posts.department_id when the report is made,
--    so the moderators' queue can filter by department without joining the post.
CREATE TABLE IF NOT EXISTS reports (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reporter_id   BIGINT UNSIGNED NOT NULL,
  target_type   ENUM('post', 'comment') NOT NULL,
  post_id       BIGINT UNSIGNED NOT NULL,
  comment_id    BIGINT UNSIGNED NULL,
  department_id BIGINT UNSIGNED NOT NULL,
  reason        ENUM('spam', 'harassment', 'inappropriate', 'misinformation', 'off_topic', 'other') NOT NULL,
  details       VARCHAR(500) NULL,
  status        ENUM('open', 'removed', 'dismissed') NOT NULL DEFAULT 'open',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_by    BIGINT UNSIGNED NULL,
  decided_at    TIMESTAMP NULL DEFAULT NULL,
  decision_note VARCHAR(500) NULL,
  PRIMARY KEY (id),
  KEY idx_reports_queue (department_id, status, created_at),
  KEY idx_reports_post (post_id),
  KEY idx_reports_comment (comment_id),
  KEY idx_reports_reporter (reporter_id, created_at),
  CONSTRAINT fk_reports_reporter   FOREIGN KEY (reporter_id)   REFERENCES users (id)       ON DELETE RESTRICT,
  CONSTRAINT fk_reports_post       FOREIGN KEY (post_id)       REFERENCES posts (id)       ON DELETE RESTRICT,
  CONSTRAINT fk_reports_comment    FOREIGN KEY (comment_id)    REFERENCES comments (id)    ON DELETE RESTRICT,
  CONSTRAINT fk_reports_department FOREIGN KEY (department_id) REFERENCES departments (id) ON DELETE RESTRICT,
  CONSTRAINT fk_reports_decided_by FOREIGN KEY (decided_by)    REFERENCES users (id)       ON DELETE RESTRICT,
  CONSTRAINT chk_reports_target CHECK (
    (target_type = 'post' AND comment_id IS NULL) OR (target_type = 'comment' AND comment_id IS NOT NULL)
  )
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 2. Blocked users (one row per blocker and blocked user: the primary key enforces it)
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id BIGINT UNSIGNED NOT NULL,
  blocked_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (blocker_id, blocked_id),
  KEY idx_user_blocks_blocker_created (blocker_id, created_at),
  KEY idx_user_blocks_blocked (blocked_id),
  CONSTRAINT fk_user_blocks_blocker FOREIGN KEY (blocker_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_user_blocks_blocked FOREIGN KEY (blocked_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT chk_user_blocks_self CHECK (blocker_id <> blocked_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
