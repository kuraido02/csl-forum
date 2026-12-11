-- CSL Forum, migration 005: Phase 5 media (several images per post, one image per comment)
-- Run ONCE per database, after 004. Take a fresh dump first.
-- It is safe to run a second time (nothing is duplicated), but there is no reason to.

USE csl_forum;

-- 1. Images of a post (up to 5 per post; the limit is checked by the server code)
CREATE TABLE IF NOT EXISTS post_images (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id    BIGINT UNSIGNED NOT NULL,
  url        VARCHAR(500) NOT NULL,
  sort_order TINYINT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_post_images_post (post_id, sort_order),
  CONSTRAINT fk_post_images_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 2. The image of a comment (at most ONE per comment: the UNIQUE key enforces it)
CREATE TABLE IF NOT EXISTS comment_images (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  comment_id BIGINT UNSIGNED NOT NULL,
  url        VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_comment_images_comment (comment_id),
  CONSTRAINT fk_comment_images_comment FOREIGN KEY (comment_id) REFERENCES comments (id) ON DELETE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

-- 3. Copy the existing single post images into post_images (they become image number 1).
--    The old column posts.image_url is NOT touched; it stays until a later cleanup.
--    Deleted posts are skipped (their image files were already removed).
--    The NOT EXISTS part makes a second run copy nothing.
INSERT INTO post_images (post_id, url, sort_order, created_at)
SELECT p.id, p.image_url, 1, p.created_at
FROM posts p
WHERE p.image_url IS NOT NULL
  AND p.image_url <> ''
  AND p.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM post_images pi WHERE pi.post_id = p.id);
