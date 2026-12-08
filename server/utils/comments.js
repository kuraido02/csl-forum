const db = require("../db");

// The one SELECT that loads a comment with its author.
// The author columns have the SAME names as in POST_SELECT (author_id,
// author_username, ...), so formatAuthor() works for comments too.
const COMMENT_SELECT = `
  SELECT cm.id, cm.post_id, cm.parent_id, cm.depth, cm.body, cm.created_at,
         cm.deleted_at, cm.deleted_by_role,
         (SELECT COALESCE(SUM(cv.value), 0) FROM comment_votes cv WHERE cv.comment_id = cm.id) AS score,
         cm.user_id AS author_id,
         u.username AS author_username,
         u.status   AS author_status,
         pr.display_name AS author_display_name,
         pr.avatar_url   AS author_avatar_url,
         pr.school_year  AS author_school_year,
         pr.year_level   AS author_year_level,
         c.id   AS author_course_id,
         c.code AS author_course_code,
         c.name AS author_course_name
  FROM comments cm
  JOIN users u ON u.id = cm.user_id
  JOIN profiles pr ON pr.user_id = u.id
  LEFT JOIN courses c ON c.id = pr.course_id
`;

// One comment by id. A deleted comment IS returned (check deleted_at yourself),
// because later rounds need to tell "deleted" from "never existed".
async function findCommentById(id) {
  const [rows] = await db.query(`${COMMENT_SELECT} WHERE cm.id = ? LIMIT 1`, [id]);
  return rows[0] || null;
}

module.exports = { COMMENT_SELECT, findCommentById };