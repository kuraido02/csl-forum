const db = require("../db");

// The score of a post: upvotes (+1) minus downvotes (-1) = the sum of all values.
// SUM() gives NULL when there are no votes, and MySQL returns the sum as text,
// so COALESCE turns NULL into 0 and Number() turns the text into a number.
async function getPostScore(postId) {
  const [[row]] = await db.query(
    "SELECT COALESCE(SUM(value), 0) AS score FROM post_votes WHERE post_id = ?",
    [postId]
  );
  return Number(row.score);
}

// The score of a comment: the sum of all its vote values (+1 and -1).
async function getCommentScore(commentId) {
  const [[row]] = await db.query(
    "SELECT COALESCE(SUM(value), 0) AS score FROM comment_votes WHERE comment_id = ?",
    [commentId]
  );
  return Number(row.score);
}

module.exports = { getPostScore, getCommentScore };