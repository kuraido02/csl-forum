-- CSL Forum, migration 008: Phase 7 warnings and bans
-- Run ONCE per database, after 007. Take a fresh dump first.
-- It is safe to run a second time (IF NOT EXISTS), but there is no reason to.

USE csl_forum;

-- 1. Warnings. One row per warning given to a user.
--    read_at stays NULL until the warned user marks the warning as read.
--    Rows are never deleted: they are the moderation history.
CREATE TABLE IF NOT EXISTS user_warnings (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  issued_by  BIGINT UNSIGNED NOT NULL,
  reason     VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at    TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_user_warnings_user (user_id, created_at),
  KEY idx_user_warnings_issuer (issued_by, created_at),
  CONSTRAINT fk_user_warnings_user   FOREIGN KEY (user_id)   REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_user_warnings_issuer FOREIGN KEY (issued_by) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 2. Bans. One row per ban (temporary or permanent).
--    A ban is ACTIVE when lifted_at IS NULL and (expires_at IS NULL or expires_at > NOW()).
--    Nothing has to run when a temporary ban runs out: the code just compares expires_at with NOW().
--    An admin who ends a ban fills lifted_at, lifted_by and lift_note.
--    Only one active ban per user is enforced in code (MySQL has no partial unique index).
CREATE TABLE IF NOT EXISTS user_bans (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    BIGINT UNSIGNED NOT NULL,
  type       ENUM('temporary', 'permanent') NOT NULL,
  reason     VARCHAR(500) NOT NULL,
  issued_by  BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NULL DEFAULT NULL,
  lifted_at  TIMESTAMP NULL DEFAULT NULL,
  lifted_by  BIGINT UNSIGNED NULL,
  lift_note  VARCHAR(500) NULL,
  PRIMARY KEY (id),
  KEY idx_user_bans_user (user_id, lifted_at, expires_at),
  KEY idx_user_bans_issuer (issued_by, created_at),
  CONSTRAINT fk_user_bans_user   FOREIGN KEY (user_id)   REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_user_bans_issuer FOREIGN KEY (issued_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_user_bans_lifter FOREIGN KEY (lifted_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT chk_user_bans_expiry CHECK (
    (type = 'temporary' AND expires_at IS NOT NULL) OR (type = 'permanent' AND expires_at IS NULL)
  )
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
