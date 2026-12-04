-- CSL Forum, migration 004: pinned comment (Phase 3, round B6)
-- Run ONCE per database, after 003. Take a fresh dump first.

USE csl_forum;

-- One pinned comment per post: the column lives on the post, so a post
-- can never have two. NULL means nothing is pinned.
ALTER TABLE posts
  ADD COLUMN pinned_comment_id BIGINT UNSIGNED NULL,
  ADD CONSTRAINT fk_posts_pinned_comment
    FOREIGN KEY (pinned_comment_id) REFERENCES comments (id) ON DELETE RESTRICT;
