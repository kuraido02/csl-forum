const express = require("express");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const { blockLimiter } = require("../middleware/rateLimiters");
const { sendError } = require("../utils/http");

const router = express.Router();

const MAX_BLOCKS = 200;
const BLOCKS_PAGE_SIZE = 20;

// Finds a user by username. Returns the row or null.
// onlyEligible = true: the user must be active and email-verified (same people who have a public profile).
async function findUserByUsername(username, onlyEligible) {
  const [rows] = await db.query(
    `SELECT id, username, role, status, email_verified_at
     FROM users WHERE username = ?`,
    [username]
  );
  const user = rows[0];
  if (!user) return null;
  if (onlyEligible && (user.status !== "active" || !user.email_verified_at)) return null;
  return user;
}

router.put("/users/:username/block", requireAuth, blockLimiter, async (req, res) => {
  try {
    const target = await findUserByUsername(req.params.username, true);
    if (!target) {
      return sendError(res, 404, "NOT_FOUND", "User not found.");
    }
    if (target.id === req.user.id) {
      return sendError(res, 400, "VALIDATION_ERROR", "You cannot block yourself.");
    }
    if (target.role === "admin") {
      return sendError(res, 400, "VALIDATION_ERROR", "You cannot block an administrator.");
    }

    // Already blocked: nothing to do, not an error
    const [existing] = await db.query(
      "SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?",
      [req.user.id, target.id]
    );
    if (existing.length > 0) return res.json({ blocked: true });

    const [[{ total }]] = await db.query(
      "SELECT COUNT(*) AS total FROM user_blocks WHERE blocker_id = ?",
      [req.user.id]
    );
    if (total >= MAX_BLOCKS) {
      return sendError(
        res,
        409,
        "CONFLICT",
        `You can block up to ${MAX_BLOCKS} users. Unblock someone first.`
      );
    }

    // INSERT IGNORE: if two identical requests arrive together, the second is skipped quietly
    await db.query("INSERT IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)", [
      req.user.id,
      target.id,
    ]);
    res.json({ blocked: true });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/users/:username/block", requireAuth, blockLimiter, async (req, res) => {
  try {
    // Unblocking only needs the user to exist (even a user who is no longer eligible)
    const target = await findUserByUsername(req.params.username, false);
    if (!target) {
      return sendError(res, 404, "NOT_FOUND", "User not found.");
    }
    await db.query("DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?", [
      req.user.id,
      target.id,
    ]);
    res.json({ blocked: false });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.get("/blocks", requireAuth, async (req, res) => {
  try {
    const pageNumber = Number(req.query.page);
    const page = Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1;
    const offset = (page - 1) * BLOCKS_PAGE_SIZE;

    // Only people who still have an active account are listed
    const fromWhere = `
      FROM user_blocks b
      JOIN users u ON u.id = b.blocked_id
      JOIN profiles pr ON pr.user_id = u.id
      WHERE b.blocker_id = ? AND u.status = 'active'`;

    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${fromWhere}`, [req.user.id]);

    const [rows] = await db.query(
      `SELECT u.id, u.username, pr.display_name, pr.avatar_url, b.created_at
       ${fromWhere}
       ORDER BY b.created_at DESC, u.id DESC
       LIMIT ? OFFSET ?`,
      [req.user.id, BLOCKS_PAGE_SIZE, offset]
    );

    const items = rows.map((row) => ({
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url,
      blockedAt: row.created_at,
    }));

    res.json({ items, page, pageSize: BLOCKS_PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;