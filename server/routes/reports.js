const express = require("express");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const { reportLimiter } = require("../middleware/rateLimiters");
const { findPostById } = require("../utils/posts");
const { findCommentById } = require("../utils/comments");
const { findFullUserById } = require("../utils/users");
const { sendError } = require("../utils/http");

const router = express.Router();

const REASONS = ["spam", "harassment", "inappropriate", "misinformation", "off_topic", "other"];
const MAX_DETAILS = 500;

// Reporting needs a school-verified account. Sends the error and returns false if not.
async function ensureSchoolVerified(req, res) {
  const user = await findFullUserById(req.user.id);
  if (!user) {
    sendError(res, 401, "UNAUTHENTICATED", "Please log in.");
    return false;
  }
  if (!user.school_verified_at) {
    sendError(res, 403, "SCHOOL_NOT_VERIFIED", "Your school ID must be verified before you can report.");
    return false;
  }
  return true;
}

// Reads { reason, details } from the body. Returns { reason, details } or null
// (after sending the 400 itself).
function readReportBody(req, res) {
  const reason = req.body && req.body.reason;
  let details = req.body && req.body.details;

  const fields = {};

  if (typeof reason !== "string" || !REASONS.includes(reason)) {
    fields.reason = "Choose one of: " + REASONS.join(", ") + ".";
  }

  if (details === undefined || details === null) {
    details = "";
  }
  if (typeof details !== "string") {
    fields.details = "Details must be text.";
    details = "";
  }
  details = details.trim();
  if (details.length > MAX_DETAILS) {
    fields.details = `Details can be at most ${MAX_DETAILS} characters.`;
  }
  if (reason === "other" && details === "" && !fields.details) {
    fields.details = "Please explain the problem when you choose \"other\".";
  }

  if (Object.keys(fields).length > 0) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Please fix the highlighted fields.",
        fields,
      },
    });
    return null;
  }

  return { reason, details: details === "" ? null : details };
}

// Saves the report. Answers 409 if this user already has an open report on the same item.
async function saveReport(res, { userId, targetType, postId, commentId, reason, details }) {
  // Already an open report by this user on this item?
  let existing;
  if (targetType === "post") {
    [existing] = await db.query(
      `SELECT id FROM reports
       WHERE reporter_id = ? AND target_type = 'post' AND post_id = ? AND status = 'open'`,
      [userId, postId]
    );
  } else {
    [existing] = await db.query(
      `SELECT id FROM reports
       WHERE reporter_id = ? AND target_type = 'comment' AND comment_id = ? AND status = 'open'`,
      [userId, commentId]
    );
  }
  if (existing.length > 0) {
    return sendError(res, 409, "CONFLICT", "You already reported this.");
  }

  // The department comes from the POST, never from the client
  const [[postRow]] = await db.query("SELECT department_id FROM posts WHERE id = ?", [postId]);

  await db.query(
    `INSERT INTO reports (reporter_id, target_type, post_id, comment_id, department_id, reason, details)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, targetType, postId, commentId, postRow.department_id, reason, details]
  );

  res.status(201).json({ reported: true });
}

router.post("/posts/:id/report", requireAuth, reportLimiter, async (req, res) => {
  try {
    if (!(await ensureSchoolVerified(req, res))) return;

    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }
    const post = await findPostById(Number(req.params.id));
    if (!post || post.status !== "approved") {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }
    if (post.author_id === req.user.id) {
      return sendError(res, 403, "FORBIDDEN", "You cannot report your own post.");
    }

    const body = readReportBody(req, res);
    if (!body) return;

    await saveReport(res, {
      userId: req.user.id,
      targetType: "post",
      postId: post.id,
      commentId: null,
      reason: body.reason,
      details: body.details,
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.post("/comments/:id/report", requireAuth, reportLimiter, async (req, res) => {
  try {
    if (!(await ensureSchoolVerified(req, res))) return;

    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }
    const comment = await findCommentById(Number(req.params.id));
    if (!comment || comment.deleted_at !== null) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }
    const post = await findPostById(comment.post_id);
    if (!post || post.status !== "approved") {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }
    if (comment.author_id === req.user.id) {
      return sendError(res, 403, "FORBIDDEN", "You cannot report your own comment.");
    }

    const body = readReportBody(req, res);
    if (!body) return;

    await saveReport(res, {
      userId: req.user.id,
      targetType: "comment",
      postId: post.id,
      commentId: comment.id,
      reason: body.reason,
      details: body.details,
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;