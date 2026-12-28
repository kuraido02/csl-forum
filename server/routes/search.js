const express = require("express");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const { searchLimiter } = require("../middleware/rateLimiters");
const formatPost = require("../utils/formatPost");
const { POST_SELECT } = require("../utils/posts");
const { decoratePosts } = require("../utils/decorate");
const { sendError } = require("../utils/http");
const { notBlockedSql } = require("../utils/blocks");

const router = express.Router();

const PAGE_SIZE = 20;
const MAX_WORDS = 5;

// Every search route needs a login, then the limiter (it counts per user id)
router.use(requireAuth, searchLimiter);

// Reads ?q= and turns it into one LIKE pattern per word, or sends the 400 and returns null.
function readQuery(req, res) {
  const raw = req.query.q;
  // ?q=a&q=b arrives as an array: that is not a valid search
  const q = typeof raw === "string" ? raw.trim() : "";

  if (q.length < 2 || q.length > 100) {
    sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
      q: "Use 2 to 100 characters.",
    });
    return null;
  }

  const patterns = q
    .split(/\s+/)
    .slice(0, MAX_WORDS)
    // Put a backslash before \, % and _ so they are searched as plain text
    .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);

  return { q, patterns };
}

// "Every word must appear in at least one of these columns".
// The column names come from our own code, never from the client.
function wordConditions(patterns, columns) {
  const sql = patterns
    .map(() => "(" + columns.map((column) => `${column} LIKE ?`).join(" OR ") + ")")
    .join(" AND ");
  const params = patterns.flatMap((pattern) => columns.map(() => pattern));
  return { sql, params };
}

function readPage(req) {
  return Math.max(parseInt(req.query.page, 10) || 1, 1);
}

// --- C1: search posts (title and body) ---
router.get("/posts", async (req, res) => {
  try {
    const search = readQuery(req, res);
    if (!search) return;
    const page = readPage(req);

    const sort =
      req.query.sort === undefined || req.query.sort === "" ? "relevance" : req.query.sort;
    if (!["relevance", "new"].includes(sort)) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        sort: "Use relevance or new.",
      });
    }

    const where = ["p.status = 'approved'", "p.deleted_at IS NULL"];
    const params = [];

    // Optional filter by organization code (same as the homepage)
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

    const words = wordConditions(search.patterns, ["p.title", "p.body"]);
    where.push(words.sql);
    params.push(...words.params);
    where.push(notBlockedSql("p.author_id"));
    params.push(req.user.id);
    const whereSql = where.join(" AND ");

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total FROM posts p WHERE ${whereSql}`,
      params
    );

    // relevance: posts with ALL words in the title first, then the rest; each group newest first
    let orderSql = "p.published_at DESC, p.id DESC";
    let orderParams = [];
    if (sort === "relevance") {
      const titleTest = search.patterns.map(() => "p.title LIKE ?").join(" AND ");
      orderSql = `CASE WHEN ${titleTest} THEN 0 ELSE 1 END ASC, ${orderSql}`;
      orderParams = search.patterns;
    }

    const [rows] = await db.query(
      `${POST_SELECT}
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT ? OFFSET ?`,
      [...params, ...orderParams, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );

    const items = rows.map((row) => formatPost(row, { summary: true }));
    await decoratePosts(items, req.user.id, { preview: true, hideBlocked: true });

    res.json({ items, page, pageSize: PAGE_SIZE, total, q: search.q });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// --- C2: search users (username and display name) ---
router.get("/users", async (req, res) => {
  try {
    const search = readQuery(req, res);
    if (!search) return;
    const page = readPage(req);

    // The same users whose public profile exists
    const words = wordConditions(search.patterns, ["u.username", "pr.display_name"]);
    const whereSql = `u.status <> 'deleted' AND u.email_verified_at IS NOT NULL AND ${words.sql} AND ${notBlockedSql("u.id")}`;
    const userParams = [...words.params, req.user.id];

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM users u
       JOIN profiles pr ON pr.user_id = u.id
       WHERE ${whereSql}`,
      userParams
    );

    const [rows] = await db.query(
      `SELECT u.id, u.username, u.role,
              pr.display_name, pr.avatar_url,
              c.id AS course_id, c.code AS course_code, c.name AS course_name
       FROM users u
       JOIN profiles pr ON pr.user_id = u.id
       LEFT JOIN courses c ON c.id = pr.course_id
       WHERE ${whereSql}
       ORDER BY pr.display_name ASC, u.username ASC
       LIMIT ? OFFSET ?`,
      [...userParams, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );

    res.json({
      items: rows.map((row) => ({
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: row.avatar_url,
        role: row.role,
        course: row.course_id
          ? { id: row.course_id, code: row.course_code, name: row.course_name }
          : null,
      })),
      page,
      pageSize: PAGE_SIZE,
      total,
      q: search.q,
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// --- C3: search organizations (code and name), no paging ---
router.get("/organizations", async (req, res) => {
  try {
    const search = readQuery(req, res);
    if (!search) return;

    const words = wordConditions(search.patterns, ["o.code", "o.name"]);

    const [rows] = await db.query(
      `SELECT o.id, o.code, o.name, COUNT(p.id) AS post_count
       FROM organizations o
       LEFT JOIN posts p
         ON p.organization_id = o.id
        AND p.status = 'approved'
        AND p.deleted_at IS NULL
       WHERE ${words.sql}
       GROUP BY o.id, o.code, o.name
       ORDER BY o.code ASC`,
      words.params
    );

    res.json({
      items: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        postCount: Number(row.post_count),
      })),
      q: search.q,
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;