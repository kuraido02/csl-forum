const express = require("express");
const { z } = require("zod");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const { findPostById } = require("../utils/posts");
const { findFullUserById } = require("../utils/users");
const { getPostScore, getCommentScore } = require("../utils/votes");
const { findCommentById } = require("../utils/comments");
const { voteLimiter } = require("../middleware/rateLimiters");
const { sendError, sendValidationError } = require("../utils/http");
const { hasBlocked } = require("../utils/blocks");

const router = express.Router();

// The vote must be exactly 1 (up) or -1 (down)
const voteSchema = z.object({
  value: z
    .number("Use 1 (up) or -1 (down).")
    .refine((value) => value === 1 || value === -1, "Use 1 (up) or -1 (down)."),
});

// Loads the post for the vote routes. Only an approved, not deleted post can
// be voted on. Returns the post row, or sends the 404 itself and returns null.
async function loadVotablePost(req, res) {
  if (!/^\d+$/.test(req.params.id)) {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }
  const post = await findPostById(Number(req.params.id));
  if (!post || post.status !== "approved") {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }
  return post;
}

// Same account check as commenting. Returns true if the user may vote,
// otherwise sends the error itself and returns false.
async function ensureSchoolVerified(req, res) {
  const user = await findFullUserById(req.user.id);
  if (!user) {
    sendError(res, 401, "UNAUTHENTICATED", "Please log in.");
    return false;
  }
  if (!user.school_verified_at) {
    sendError(
      res,
      403,
      "SCHOOL_NOT_VERIFIED",
      "Your school ID must be verified before you can vote."
    );
    return false;
  }
  return true;
}

// Vote up or down (or switch an earlier vote)
router.put("/posts/:id/vote", requireAuth, voteLimiter, async (req, res) => {
  try {
    // 1. The post must be visible
    const post = await loadVotablePost(req, res);
    if (!post) return;

    // 2. You cannot vote on your own post
    if (post.author_id === req.user.id) {
      return sendError(res, 403, "FORBIDDEN", "You cannot vote on your own post.");
    }
    // The author of the post blocked you
    if (await hasBlocked(post.author_id, req.user.id)) {
      return sendError(res, 403, "FORBIDDEN", "You can't interact with this user.");
    }

    // 3. Same account check as commenting
    if (!(await ensureSchoolVerified(req, res))) return;

    // 4. The value must be 1 or -1
    const parsed = voteSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const { value } = parsed.data;

    // 5. Save the vote. The table's primary key is (user_id, post_id), so a user
    //    can only ever have ONE row per post. If the row exists already, the
    //    value is replaced (the same value changes nothing).
    await db.query(
      `INSERT INTO post_votes (user_id, post_id, value)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value)`,
      [req.user.id, post.id, value]
    );

    res.json({ score: await getPostScore(post.id), myVote: value });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// Remove your vote
router.delete("/posts/:id/vote", requireAuth, voteLimiter, async (req, res) => {
  try {
    const post = await loadVotablePost(req, res);
    if (!post) return;

    // Nothing happens if you had no vote. It is not an error.
    await db.query("DELETE FROM post_votes WHERE user_id = ? AND post_id = ?", [
      req.user.id,
      post.id,
    ]);

    res.json({ score: await getPostScore(post.id), myVote: null });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// Loads the comment for the vote routes. Only a live comment on a visible
// (approved) post can be voted on. Returns the row, or sends the 404 and returns null.
async function loadVotableComment(req, res) {
  if (!/^\d+$/.test(req.params.id)) {
    sendError(res, 404, "NOT_FOUND", "Comment not found.");
    return null;
  }
  const comment = await findCommentById(Number(req.params.id));
  if (!comment || comment.deleted_at !== null) {
    sendError(res, 404, "NOT_FOUND", "Comment not found.");
    return null;
  }
  const post = await findPostById(comment.post_id);
  if (!post || post.status !== "approved") {
    sendError(res, 404, "NOT_FOUND", "Comment not found.");
    return null;
  }
  return comment;
}

router.put("/comments/:id/vote", requireAuth, voteLimiter, async (req, res) => {
  try {
    // 1. The comment must be visible
    const comment = await loadVotableComment(req, res);
    if (!comment) return;

    // 2. You cannot vote on your own comment
    if (comment.author_id === req.user.id) {
      return sendError(res, 403, "FORBIDDEN", "You cannot vote on your own comment.");
    }
    // The writer of the comment blocked you
    if (await hasBlocked(comment.author_id, req.user.id)) {
      return sendError(res, 403, "FORBIDDEN", "You can't interact with this user.");
    }

    // 3. Same account check as commenting
    if (!(await ensureSchoolVerified(req, res))) return;

    // 4. The value must be 1 or -1
    const parsed = voteSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const { value } = parsed.data;

    // 5. One row per (user, comment): a second vote replaces the first
    await db.query(
      `INSERT INTO comment_votes (user_id, comment_id, value)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value)`,
      [req.user.id, comment.id, value]
    );

    res.json({ score: await getCommentScore(comment.id), myVote: value });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/comments/:id/vote", requireAuth, voteLimiter, async (req, res) => {
  try {
    const comment = await loadVotableComment(req, res);
    if (!comment) return;

    // Nothing happens if you had no vote. It is not an error.
    await db.query("DELETE FROM comment_votes WHERE user_id = ? AND comment_id = ?", [
      req.user.id,
      comment.id,
    ]);

    res.json({ score: await getCommentScore(comment.id), myVote: null });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;