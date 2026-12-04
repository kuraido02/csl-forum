const express = require("express");
const { z } = require("zod");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const formatComment = require("../utils/formatComment");
const { COMMENT_SELECT, findCommentById } = require("../utils/comments");
const { findPostById } = require("../utils/posts");
const { findFullUserById } = require("../utils/users");
const { sendError, sendValidationError } = require("../utils/http");

const router = express.Router();

// Contract, section 8: replies go at most 6 levels deep, a post holds at most 500 comments.
// (To test these quickly, lower the numbers for a moment, then put them back.)
const MAX_DEPTH = 6;
const MAX_COMMENTS_PER_POST = 500;

// The comment text: 1 to 2000 characters, spaces trimmed. Used for writing AND editing.
const commentBodyRule = z
  .string("Required.")
  .trim()
  .min(1, "Required.")
  .max(2000, "Up to 2000 characters.");

const createCommentSchema = z.object({
  body: commentBodyRule,
  // parentId is optional: missing or null means a top-level comment
  parentId: z
    .number("Must be a number.")
    .int("Must be a whole number.")
    .positive("Must be a positive number.")
    .nullable()
    .optional(),
});

router.post("/posts/:postId/comments", requireAuth, async (req, res) => {
  try {
    // 1. Who is commenting? Same account check as posting (but no course needed)
    const user = await findFullUserById(req.user.id);
    if (!user) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");
    if (!user.school_verified_at) {
      return sendError(
        res,
        403,
        "SCHOOL_NOT_VERIFIED",
        "Your school ID must be verified before you can comment."
      );
    }

    // 2. The post must exist AND be visible to everyone (approved, not deleted)
    if (!/^\d+$/.test(req.params.postId)) {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }
    const post = await findPostById(Number(req.params.postId));
    if (!post || post.status !== "approved") {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }

    // 3. Validate the text and the optional parentId
    const parsed = createCommentSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const { body } = parsed.data;
    const parentId = parsed.data.parentId ?? null;

    // 4. A reply: the parent must be a live comment of THIS post, not too deep
    let depth = 1;
    if (parentId !== null) {
      const [parentRows] = await db.query(
        "SELECT id, post_id, depth, deleted_at FROM comments WHERE id = ?",
        [parentId]
      );
      const parent = parentRows[0];

      if (!parent || parent.post_id !== post.id || parent.deleted_at !== null) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          parentId: "Reply to a comment of this post.",
        });
      }
      depth = parent.depth + 1;
      if (depth > MAX_DEPTH) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          parentId: `Replies can go at most ${MAX_DEPTH} levels deep.`,
        });
      }
    }

    // 5. A post holds at most 500 comments (deleted ones do not count)
    const [[{ total }]] = await db.query(
      "SELECT COUNT(*) AS total FROM comments WHERE post_id = ? AND deleted_at IS NULL",
      [post.id]
    );
    if (total >= MAX_COMMENTS_PER_POST) {
      return sendError(res, 409, "CONFLICT", "This post has reached its comment limit.");
    }

    // 6. Save it, then load it back so the answer has the author and the dates
    const [result] = await db.query(
      "INSERT INTO comments (post_id, user_id, parent_id, depth, body) VALUES (?, ?, ?, ?, ?)",
      [post.id, user.id, parentId, depth, body]
    );
    const row = await findCommentById(result.insertId);

    res.status(201).json({ comment: formatComment(row) });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// All comments of a post: one flat list, oldest first. The frontend builds the tree.
router.get("/posts/:postId/comments", requireAuth, async (req, res) => {
  try {
    // 1. The post must exist and be visible to everyone (approved, not deleted)
    if (!/^\d+$/.test(req.params.postId)) {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }
    const post = await findPostById(Number(req.params.postId));
    if (!post || post.status !== "approved") {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }

    // 2. ALL comments of the post, deleted ones too. A reply is always newer
    //    than its parent, so a parent always comes BEFORE its replies in this list.
    const [rows] = await db.query(
      `${COMMENT_SELECT}
       WHERE cm.post_id = ?
       ORDER BY cm.created_at ASC, cm.id ASC`,
      [post.id]
    );

    // 3. Decide which rows to send. Walk from the NEWEST row to the OLDEST:
    //    - a live comment is always kept;
    //    - a deleted comment is kept only if a kept reply points to it
    //      (it becomes a placeholder so the replies keep their place).
    //    Every kept row also marks its parent as "needed".
    const needed = new Set();
    const kept = [];
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const isDeleted = row.deleted_at !== null;
      if (isDeleted && !needed.has(row.id)) continue;

      kept.push(row);
      if (row.parent_id !== null) needed.add(row.parent_id);
    }
    kept.reverse(); // back to oldest first

    // 4. total counts only live comments (placeholders are not counted)
    const total = kept.filter((row) => row.deleted_at === null).length;

    res.json({
      items: kept.map((row) => formatComment(row)),
      total,
      pinnedCommentId: null, // pinning comes in round B6
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// Editing: only the text can change
const updateCommentSchema = z.object({ body: commentBodyRule });

router.patch("/comments/:id", requireAuth, async (req, res) => {
  try {
    // 1. The comment must exist and must not be deleted
    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }
    const comment = await findCommentById(Number(req.params.id));
    if (!comment || comment.deleted_at !== null) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    // 2. Its post must still be visible. If the post went back to pending
    //    or was deleted, the comment is hidden too (404, like everyone else).
    const post = await findPostById(comment.post_id);
    if (!post || post.status !== "approved") {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    // 3. Only the author may edit. The viewer can see the comment, so it is 403.
    if (comment.author_id !== req.user.id) {
      return sendError(res, 403, "FORBIDDEN", "You can only edit your own comments.");
    }

    // 4. Same account check as writing a comment
    const user = await findFullUserById(req.user.id);
    if (!user) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");
    if (!user.school_verified_at) {
      return sendError(
        res,
        403,
        "SCHOOL_NOT_VERIFIED",
        "Your school ID must be verified before you can comment."
      );
    }

    // 5. Validate the new text
    const parsed = updateCommentSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);

    // 6. Save it. "deleted_at IS NULL" makes sure a comment that was deleted
    //    a moment ago cannot be changed.
    await db.query("UPDATE comments SET body = ? WHERE id = ? AND deleted_at IS NULL", [
      parsed.data.body,
      comment.id,
    ]);

    // 7. Load it again and send it back
    const row = await findCommentById(comment.id);
    res.json({ comment: formatComment(row) });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/comments/:id", requireAuth, async (req, res) => {
  try {
    // 1. The comment must exist and must not be deleted already
    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }
    const comment = await findCommentById(Number(req.params.id));
    if (!comment || comment.deleted_at !== null) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    // 2. Its post must still be visible (same rule as editing)
    const post = await findPostById(comment.post_id);
    if (!post || post.status !== "approved") {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    // 3. Only the author may delete it here (moderators use their own route, round D)
    if (comment.author_id !== req.user.id) {
      return sendError(res, 403, "FORBIDDEN", "You can only delete your own comments.");
    }

    // 4. Soft delete: the row stays, but it is marked as deleted by its author.
    //    "deleted_at IS NULL" keeps a double click from deleting it twice.
    const [result] = await db.query(
      `UPDATE comments
       SET deleted_at = NOW(), deleted_by_user_id = ?, deleted_by_role = 'author'
       WHERE id = ? AND deleted_at IS NULL`,
      [req.user.id, comment.id]
    );
    if (result.affectedRows === 0) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    res.status(204).send();
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;