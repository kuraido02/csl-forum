const express = require("express");
const db = require("../db");
const formatPost = require("../utils/formatPost");
const { POST_SELECT } = require("../utils/posts");
const { publicLimiter } = require("../middleware/rateLimiters");
const { sendError } = require("../utils/http");

const router = express.Router();

const PREVIEW_SIZE = 10;

// Keep ONLY what a guest may see. We start from the normal formatted post and copy
// field by field, so a field added to posts later can never leak by accident.
function toPublicPost(post) {
  return {
    id: post.id,
    title: post.title,
    excerpt: post.excerpt,
    organization: post.organization,
    author: {
      displayName: post.author.displayName,
      course: post.author.course ? { code: post.author.course.code } : null,
    },
    score: post.score,
    commentCount: post.commentCount,
    publishedAt: post.publishedAt,
  };
}

// No login here (no requireAuth). Only the IP limiter.
router.get("/posts", publicLimiter, async (req, res) => {
  try {
    const where = ["p.status = 'approved'", "p.deleted_at IS NULL"];
    const params = [];

    // Optional ?organization=BSCS (a code, like the homepage filter)
    const code = req.query.organization;
    if (code !== undefined && code !== "") {
      const [orgRows] = await db.query("SELECT id FROM organizations WHERE code = ?", [
        String(code),
      ]);
      if (!orgRows[0]) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          organization: "Unknown organization.",
        });
      }
      where.push("p.organization_id = ?");
      params.push(orgRows[0].id);
    }

    const [rows] = await db.query(
      `${POST_SELECT}
       WHERE ${where.join(" AND ")}
       ORDER BY p.published_at DESC, p.id DESC
       LIMIT ?`,
      [...params, PREVIEW_SIZE]
    );

    res.json({
      items: rows.map((row) => toPublicPost(formatPost(row, { summary: true }))),
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;