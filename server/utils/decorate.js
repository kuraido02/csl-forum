const db = require("../db");
const { formatAuthor } = require("./formatPost");
const { notBlockedSql, loadBlockedIds } = require("./blocks");

// The votes of ONE viewer on a list of items, as a Map: itemId -> 1 or -1.
// `table` and `column` come from our own code below, never from the user.
async function loadMyVotes(table, column, ids, viewerId) {
  const votes = new Map();
  if (ids.length === 0) return votes;

  const [rows] = await db.query(
    `SELECT ${column} AS item_id, value FROM ${table}
     WHERE user_id = ? AND ${column} IN (?)`,
    [viewerId, ids]
  );
  for (const row of rows) votes.set(row.item_id, row.value);
  return votes;
}

// The preview comment of each post in a list, as a Map: postId -> preview.
// ONE query for the whole page. For every post it picks ONE comment:
//   1. the pinned comment (also if it is a reply), else
//   2. the live top-level comment with the highest score (a tie: the oldest).
async function findPreviewComments(postIds, viewerId, hideBlocked) {
  const previews = new Map();
  if (postIds.length === 0) return previews;

  const [rows] = await db.query(
    `SELECT * FROM (
       SELECT x.*,
              ROW_NUMBER() OVER (
                PARTITION BY x.post_id
                ORDER BY x.is_pinned DESC, x.score DESC, x.created_at ASC, x.id ASC
              ) AS rn
       FROM (
         SELECT cm.id, cm.post_id, cm.body, cm.created_at,
                cm.user_id AS author_id,
                IF(cm.id = p.pinned_comment_id, 1, 0) AS is_pinned,
                (SELECT COALESCE(SUM(cv.value), 0) FROM comment_votes cv
                  WHERE cv.comment_id = cm.id) AS score,
                (SELECT cv2.value FROM comment_votes cv2
                  WHERE cv2.comment_id = cm.id AND cv2.user_id = ?) AS my_vote,
                (SELECT COUNT(*) FROM saved_comments sc
                  WHERE sc.comment_id = cm.id AND sc.user_id = ?) AS my_saved,  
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
         JOIN posts p ON p.id = cm.post_id
         JOIN users u ON u.id = cm.user_id
         JOIN profiles pr ON pr.user_id = u.id
         LEFT JOIN courses c ON c.id = pr.course_id
         WHERE cm.post_id IN (?)
           AND cm.deleted_at IS NULL
           AND (cm.parent_id IS NULL OR cm.id = p.pinned_comment_id)
          ${hideBlocked ? "AND " + notBlockedSql("cm.user_id") : ""}
       ) x
     ) y
     WHERE y.rn = 1`,
     hideBlocked ? [viewerId, viewerId, postIds, viewerId] : [viewerId, viewerId, postIds]
  );

  for (const row of rows) {
    previews.set(row.post_id, {
      id: row.id,
      body: row.body.slice(0, 200),
      createdAt: row.created_at,
      score: Number(row.score),
      myVote: row.my_vote ?? null,
      saved: Number(row.my_saved) > 0,
      author: formatAuthor(row),
    });
  }
  return previews;
}

// The images of a list of posts, as a Map: postId -> [{ id, url }], in gallery order.
async function loadPostImages(postIds) {
  const images = new Map();
  if (postIds.length === 0) return images;

  const [rows] = await db.query(
    `SELECT id, post_id, url FROM post_images
     WHERE post_id IN (?)
     ORDER BY sort_order ASC, id ASC`,
    [postIds]
  );
  for (const row of rows) {
    if (!images.has(row.post_id)) images.set(row.post_id, []);
    images.get(row.post_id).push({ id: row.id, url: row.url });
  }
  return images;
}

// Which of these items did the viewer save? Returns a Set of ids.
// `table` and `column` come from our own code, never from the user.
async function loadSaved(table, column, ids, viewerId) {
  const saved = new Set();
  if (ids.length === 0) return saved;

  const [rows] = await db.query(
    `SELECT ${column} AS item_id FROM ${table} WHERE user_id = ? AND ${column} IN (?)`,
    [viewerId, ids]
  );
  for (const row of rows) saved.add(row.item_id);
  return saved;
}

// Adds what depends on WHO is looking to formatted posts (one post or a list):
//   myVote always, and previewComment when { preview: true } (for lists).
async function decoratePosts(posts, viewerId, { preview = false, hideBlocked = false } = {}) {
  const list = Array.isArray(posts) ? posts : [posts];
  if (list.length === 0) return;

  const ids = list.map((post) => post.id);
  const votes = await loadMyVotes("post_votes", "post_id", ids, viewerId);
  const images = await loadPostImages(ids);
  const saved = await loadSaved("saved_posts", "post_id", ids, viewerId);
  const previews = preview ? await findPreviewComments(ids, viewerId, hideBlocked) : null;

  for (const post of list) {
    post.myVote = votes.get(post.id) ?? null;
    post.images = images.get(post.id) ?? [];
    // imageUrl stays for the old screens: it is the first image
    post.imageUrl = post.images.length > 0 ? post.images[0].url : null;
    if (previews) post.previewComment = previews.get(post.id) ?? null;
    post.saved = saved.has(post.id);
  }
}

// The image of each comment, as a Map: commentId -> [{ id, url }] (0 or 1 item).
async function loadCommentImages(commentIds) {
  const images = new Map();
  if (commentIds.length === 0) return images;

  const [rows] = await db.query(
    "SELECT id, comment_id, url FROM comment_images WHERE comment_id IN (?)",
    [commentIds]
  );
  for (const row of rows) {
    images.set(row.comment_id, [{ id: row.id, url: row.url }]);
  }
  return images;
}

// The same for formatted comments: myVote and images. Deleted placeholders are left alone.
async function decorateComments(comments, viewerId, { hideBlocked = false } = {}) {
  // Every comment says whether it is hidden because of a block
  for (const comment of comments) comment.blocked = false;

  let live = comments.filter((comment) => !comment.deleted);

  // Comments written by someone the viewer blocked become placeholders
  if (hideBlocked && live.length > 0) {
    const blockedIds = await loadBlockedIds(viewerId);
    if (blockedIds.size > 0) {
      for (const comment of live) {
        if (comment.author && blockedIds.has(comment.author.id)) {
          Object.assign(comment, {
            body: null,
            author: null,
            images: [],
            score: 0,
            myVote: null,
            saved: false,
            pinned: false,
            blocked: true,
          });
        }
      }
      live = live.filter((comment) => !comment.blocked);
    }
  }

  if (live.length === 0) return;

  const ids = live.map((comment) => comment.id);
  const votes = await loadMyVotes("comment_votes", "comment_id", ids, viewerId);
  const images = await loadCommentImages(ids);
  const saved = await loadSaved("saved_comments", "comment_id", ids, viewerId);

  for (const comment of live) {
    comment.myVote = votes.get(comment.id) ?? null;
    comment.images = images.get(comment.id) ?? [];
    comment.saved = saved.has(comment.id);
  }
}

module.exports = { decoratePosts, decorateComments };