const db = require("../db");

// A piece of SQL: "this author is NOT someone the viewer blocked".
// `column` comes from our own code (like "p.author_id"), never from the client.
// The text has ONE "?" mark: pass the viewer's id for it.
function notBlockedSql(column) {
  return `${column} NOT IN (SELECT blocked_id FROM user_blocks WHERE blocker_id = ?)`;
}

// The ids of everyone the viewer blocked, as a Set (to ask .has(id))
async function loadBlockedIds(viewerId) {
  const [rows] = await db.query("SELECT blocked_id FROM user_blocks WHERE blocker_id = ?", [
    viewerId,
  ]);
  return new Set(rows.map((row) => row.blocked_id));
}

// Did `blockerId` block `blockedId`? (true or false)
async function hasBlocked(blockerId, blockedId) {
  const [rows] = await db.query(
    "SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?",
    [blockerId, blockedId]
  );
  return rows.length > 0;
}

module.exports = { notBlockedSql, loadBlockedIds, hasBlocked };