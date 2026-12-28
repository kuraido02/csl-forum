const express = require("express");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const { saveLimiter } = require("../middleware/rateLimiters");
const { findPostById } = require("../utils/posts");
const { findCommentById } = require("../utils/comments");
const { findFullUserById } = require("../utils/users");
const { sendError } = require("../utils/http");
const { POST_SELECT } = require("../utils/posts");
const { COMMENT_SELECT } = require("../utils/comments");
const formatPost = require("../utils/formatPost");
const formatComment = require("../utils/formatComment");
const { decoratePosts, decorateComments } = require("../utils/decorate");
const { notBlockedSql } = require("../utils/blocks");

const router = express.Router();

const MAX_SAVED = 200; // saved posts, and saved comments, per user

const PAGE_SIZE = 20;

// "?page=3" becomes 3. Missing or invalid becomes 1.
function readPage(value) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

// Saving needs a school-verified account. Sends the error and returns false if not.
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
      "Your school ID must be verified before you can save."
    );
    return false;
  }
  return true;
}

// The post must exist and be visible to everyone (approved, not deleted)
async function loadSavablePost(req, res) {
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

// The comment must be live, under an approved post
async function loadSavableComment(req, res) {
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

// One function for both kinds, so the logic is written once.
// `table` and `column` come from our own code below, never from the client.
async function saveItem(table, column, userId, itemId, res) {
  // Already saved: nothing to do, not an error
  const [existing] = await db.query(
    `SELECT 1 FROM ${table} WHERE user_id = ? AND ${column} = ?`,
    [userId, itemId]
  );
  if (existing.length > 0) return res.json({ saved: true });

  const [[{ total }]] = await db.query(
    `SELECT COUNT(*) AS total FROM ${table} WHERE user_id = ?`,
    [userId]
  );
  if (total >= MAX_SAVED) {
    return sendError(
      res,
      409,
      "CONFLICT",
      `You can save up to ${MAX_SAVED} items here. Remove one first.`
    );
  }

  // INSERT IGNORE: if two requests arrive at once, the second one is skipped quietly
  await db.query(`INSERT IGNORE INTO ${table} (user_id, ${column}) VALUES (?, ?)`, [
    userId,
    itemId,
  ]);
  res.json({ saved: true });
}

router.put("/posts/:id/save", requireAuth, saveLimiter, async (req, res) => {
  try {
    if (!(await ensureSchoolVerified(req, res))) return;
    const post = await loadSavablePost(req, res);
    if (!post) return;
    await saveItem("saved_posts", "post_id", req.user.id, post.id, res);
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/posts/:id/save", requireAuth, saveLimiter, async (req, res) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }
    // No visibility check: you can always remove a save, even of a hidden post
    await db.query("DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?", [
      req.user.id,
      Number(req.params.id),
    ]);
    res.json({ saved: false });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.put("/comments/:id/save", requireAuth, saveLimiter, async (req, res) => {
  try {
    if (!(await ensureSchoolVerified(req, res))) return;
    const comment = await loadSavableComment(req, res);
    if (!comment) return;
    await saveItem("saved_comments", "comment_id", req.user.id, comment.id, res);
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/comments/:id/save", requireAuth, saveLimiter, async (req, res) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }
    await db.query("DELETE FROM saved_comments WHERE user_id = ? AND comment_id = ?", [
      req.user.id,
      Number(req.params.id),
    ]);
    res.json({ saved: false });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.get("/saved/posts", requireAuth, async (req, res) => {
  try {
    const page = readPage(req.query.page);
    const offset = (page - 1) * PAGE_SIZE;

    // Only saves whose post is still visible
    const visible = `
      FROM saved_posts sp
      JOIN posts p ON p.id = sp.post_id
      WHERE sp.user_id = ? AND p.status = 'approved' AND p.deleted_at IS NULL
        AND ${notBlockedSql("p.author_id")}`;

    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${visible}`, [
      req.user.id,
      req.user.id,
    ]);

    // Which posts are on this page, newest saved first
    const [saved] = await db.query(
      `SELECT sp.post_id, sp.created_at ${visible}
       ORDER BY sp.created_at DESC, sp.post_id DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, req.user.id, PAGE_SIZE, offset]
    );

    let items = [];
    if (saved.length > 0) {
      // Load those posts in the normal post shape
      const ids = saved.map((row) => row.post_id);
      const [rows] = await db.query(`${POST_SELECT} WHERE p.id IN (?)`, [ids]);
      const byId = new Map(rows.map((row) => [row.id, formatPost(row, { summary: true })]));

      // Back into saved order, plus savedAt
      items = saved
        .filter((row) => byId.has(row.post_id))
        .map((row) => ({ ...byId.get(row.post_id), savedAt: row.created_at }));

      await decoratePosts(items, req.user.id, { preview: true, hideBlocked: true });
    }

    res.json({ items, page, pageSize: PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.get("/saved/comments", requireAuth, async (req, res) => {
  try {
    const page = readPage(req.query.page);
    const offset = (page - 1) * PAGE_SIZE;

    // Only saves whose comment is live AND whose post is still visible
    const visible = `
      FROM saved_comments sc
      JOIN comments c ON c.id = sc.comment_id
      JOIN posts p ON p.id = c.post_id
      WHERE sc.user_id = ? AND c.deleted_at IS NULL
        AND p.status = 'approved' AND p.deleted_at IS NULL
        AND ${notBlockedSql("c.user_id")}`;

    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${visible}`, [req.user.id, req.user.id]);

    const [saved] = await db.query(
      `SELECT sc.comment_id, sc.created_at, p.id AS post_id, p.title AS post_title
       ${visible}
       ORDER BY sc.created_at DESC, sc.comment_id DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, req.user.id, PAGE_SIZE, offset]
    );

    let items = [];
    if (saved.length > 0) {
      const ids = saved.map((row) => row.comment_id);
      const [rows] = await db.query(`${COMMENT_SELECT} WHERE cm.id IN (?)`, [ids]);
      const byId = new Map(rows.map((row) => [row.id, formatComment(row)]));

      items = saved
        .filter((row) => byId.has(row.comment_id))
        .map((row) => ({
          ...byId.get(row.comment_id),
          savedAt: row.created_at,
          post: { id: row.post_id, title: row.post_title },
        }));

      await decorateComments(items, req.user.id);
    }

    res.json({ items, page, pageSize: PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;