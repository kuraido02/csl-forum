const express = require("express");
const { z } = require("zod");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const formatComment = require("../utils/formatComment");
const { COMMENT_SELECT, findCommentById } = require("../utils/comments");
const { findPostById } = require("../utils/posts");
const { findFullUserById } = require("../utils/users");
const { sendError, sendValidationError } = require("../utils/http");
const { commentLimiter } = require("../middleware/rateLimiters");
const { decorateComments } = require("../utils/decorate");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const {
  detectImageType,
  commentDir,
  MAX_IMAGE_BYTES,
  removeCommentImage,
} = require("../utils/images");
const { hasBlocked } = require("../utils/blocks");

const router = express.Router();

// Contract, section 8: replies go at most 6 levels deep, a post holds at most 500 comments.
// (To test these quickly, lower the numbers for a moment, then put them back.)
const MAX_DEPTH = 6;
const MAX_COMMENTS_PER_POST = 500;

// One optional image per comment, kept in memory (max 5 MB) until we have checked it
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});

// A JSON request passes through untouched. A multipart request has its text
// fields read and its file (field "image") placed in req.file.
function readCommentForm(req, res, next) {
  upload.single("image")(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? "Image must be 5 MB or smaller."
          : "Upload one image in the field named 'image'.";
      return sendError(res, 400, "VALIDATION_ERROR", message, { image: message });
    }
    next(err);
  });
}

// The text may be empty ONLY when an image is attached (checked in the route)
const commentTextRule = z.string("Must be text.").trim().max(2000, "Up to 2000 characters.");

const createCommentSchema = z.object({
  body: commentTextRule.optional(),
  // parentId is optional: missing, "" or null means a top-level comment.
  // In a multipart form it arrives as text ("205"), so it is turned into a number first.
  parentId: z
    .preprocess(
      (value) =>
        value === "" || value === null || value === undefined
          ? null
          : typeof value === "string"
            ? Number(value)
            : value,
      z
        .number("Must be a number.")
        .int("Must be a whole number.")
        .positive("Must be a positive number.")
        .nullable()
    )
    .optional(),
});

router.post(
  "/posts/:postId/comments",
  requireAuth,
  commentLimiter,
  readCommentForm,
  async (req, res) => {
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
      // The author of the post blocked you: you cannot comment on their post
      if (await hasBlocked(post.author_id, user.id)) {
        return sendError(res, 403, "FORBIDDEN", "You can't interact with this user.");
      }

      // 3. Validate the text and the optional parentId
      const parsed = createCommentSchema.safeParse(req.body ?? {});
      if (!parsed.success) return sendValidationError(res, parsed.error);
      const body = parsed.data.body ?? "";
      const parentId = parsed.data.parentId ?? null;

      // A comment needs text OR an image
      if (body === "" && !req.file) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          body: "Write something or add an image.",
        });
      }

      // If there is an image, check what it REALLY is (first bytes, not the file name)
      let imageType = null;
      if (req.file) {
        imageType = detectImageType(req.file.buffer);
        if (!imageType) {
          const message = "Only JPEG, PNG, WebP or GIF images are allowed.";
          return sendError(res, 400, "VALIDATION_ERROR", message, { image: message });
        }
      }

      // 4. A reply: the parent must be a live comment of THIS post, not too deep
      let depth = 1;
      if (parentId !== null) {
        const [parentRows] = await db.query(
          "SELECT id, post_id, user_id, depth, deleted_at FROM comments WHERE id = ?",
          [parentId]
        );
        const parent = parentRows[0];

        if (!parent || parent.post_id !== post.id || parent.deleted_at !== null) {
          return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
            parentId: "Reply to a comment of this post.",
          });
        }
        // The writer of that comment blocked you: you cannot reply to them
        if (await hasBlocked(parent.user_id, user.id)) {
          return sendError(res, 403, "FORBIDDEN", "You can't interact with this user.");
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

      // 6. Save the comment and its image together, or neither
      const conn = await db.getConnection();
      let savedFile = null;
      let commentId;
      try {
        await conn.beginTransaction();

        const [result] = await conn.query(
          "INSERT INTO comments (post_id, user_id, parent_id, depth, body) VALUES (?, ?, ?, ?, ?)",
          [post.id, user.id, parentId, depth, body]
        );
        commentId = result.insertId;

        if (req.file) {
          const filename = `${commentId}-${Date.now()}.${imageType}`;
          savedFile = path.join(commentDir, filename);
          await fs.promises.writeFile(savedFile, req.file.buffer);
          await conn.query("INSERT INTO comment_images (comment_id, url) VALUES (?, ?)", [
            commentId,
            `/uploads/comments/${filename}`,
          ]);
        }

        await conn.commit();
      } catch (err) {
        await conn.rollback();
        // The database says "no comment", so the file must not stay on disk either
        if (savedFile) fs.promises.unlink(savedFile).catch(() => {});
        throw err;
      } finally {
        conn.release();
      }

      // 7. Load it back so the answer has the author, the dates and the image
      const row = await findCommentById(commentId);
      const comment = formatComment(row);
      await decorateComments([comment], req.user.id);

      res.status(201).json({ comment });
    } catch (err) {
      console.error(err);
      sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
    }
  }
);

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

    // The pinned comment is sent only while it is a live comment of this post
    const pinnedId = post.pinned_comment_id;
    const pinnedIsLive =
      pinnedId !== null && kept.some((row) => row.id === pinnedId && row.deleted_at === null);

    const items = kept.map((row) =>
      formatComment(row, { pinned: pinnedIsLive && row.id === pinnedId })
    );
    await decorateComments(items, req.user.id, { hideBlocked: true });

    // If the pinned comment is hidden by a block, do not point to it
    const pinnedItem = items.find((item) => item.id === pinnedId);
    const showPinned = pinnedIsLive && pinnedItem && !pinnedItem.blocked;

    res.json({ items, total, pinnedCommentId: showPinned ? pinnedId : null });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// Editing: only the text can change
const updateCommentSchema = z.object({ body: commentTextRule });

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

    // The text may be emptied only when the comment has an image
    if (parsed.data.body === "") {
      const [imageRows] = await db.query("SELECT id FROM comment_images WHERE comment_id = ?", [
        comment.id,
      ]);
      if (imageRows.length === 0) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          body: "Required.",
        });
      }
    }

    // 6. Save it. "deleted_at IS NULL" makes sure a comment that was deleted
    //    a moment ago cannot be changed.
    await db.query("UPDATE comments SET body = ? WHERE id = ? AND deleted_at IS NULL", [
      parsed.data.body,
      comment.id,
    ]);

    // 7. Load it again (with its image) and send it back
    const row = await findCommentById(comment.id);
    const updated = formatComment(row);
    await decorateComments([updated], req.user.id);
    res.json({ comment: updated });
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

    // If this comment was the pinned one, the pin goes away with it
    await db.query(
      "UPDATE posts SET pinned_comment_id = NULL, updated_at = updated_at WHERE id = ? AND pinned_comment_id = ?",
      [post.id, comment.id]
    );

    // The image file is not needed any more (the row stays with the soft-deleted comment)
    const [images] = await db.query("SELECT url FROM comment_images WHERE comment_id = ?", [
      comment.id,
    ]);
    images.forEach((image) => removeCommentImage(image.url));

    res.status(204).send();
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

const COMMENTS_PAGE_SIZE = 20;

// The Comments tab of a profile. Not public: only the user, an admin, or a
// moderator of the department of THAT user's registered course may open it.
router.get("/users/:username/comments", requireAuth, async (req, res) => {
  try {
    // 1. Find the user whose comments are wanted (same rule as the public profile)
    const [userRows] = await db.query(
      `SELECT u.id, c.department_id
       FROM users u
       JOIN profiles pr ON pr.user_id = u.id
       LEFT JOIN courses c ON c.id = pr.course_id
       WHERE u.username = ?
         AND u.status <> 'deleted'
         AND u.email_verified_at IS NOT NULL
       LIMIT 1`,
      [req.params.username]
    );
    const target = userRows[0];
    if (!target) return sendError(res, 404, "NOT_FOUND", "User not found.");

    // 2. Who is asking? Only 3 kinds of viewers are allowed in.
    const viewer = await findFullUserById(req.user.id);
    if (!viewer) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");

    const isOwner = viewer.id === target.id;
    const isAdmin = viewer.role === "admin";
    // A moderator only counts for users of THEIR department. A user without a
    // course (department null) can only be opened by themself or an admin.
    const isDepartmentModerator =
      target.department_id !== null &&
      viewer.moderator_department_id === target.department_id;

    if (!isOwner && !isAdmin && !isDepartmentModerator) {
      return sendError(res, 403, "FORBIDDEN", "You cannot see this user's comments.");
    }

    // 3. Their live comments on posts everyone can see, newest first
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const whereSql = `cm.user_id = ?
      AND cm.deleted_at IS NULL
      AND p.status = 'approved'
      AND p.deleted_at IS NULL`;

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM comments cm
       JOIN posts p ON p.id = cm.post_id
       WHERE ${whereSql}`,
      [target.id]
    );

    const [rows] = await db.query(
      `${COMMENT_SELECT}
       JOIN posts p ON p.id = cm.post_id
       WHERE ${whereSql}
       ORDER BY cm.created_at DESC, cm.id DESC
       LIMIT ? OFFSET ?`,
      [target.id, COMMENTS_PAGE_SIZE, (page - 1) * COMMENTS_PAGE_SIZE]
    );

    // 4. One extra query for the titles of the posts on this page
    const titles = new Map();
    if (rows.length > 0) {
      const postIds = [...new Set(rows.map((row) => row.post_id))];
      const [postRows] = await db.query("SELECT id, title FROM posts WHERE id IN (?)", [
        postIds,
      ]);
      for (const postRow of postRows) titles.set(postRow.id, postRow.title);
    }

    const items = rows.map((row) => ({
      ...formatComment(row),
      post: { id: row.post_id, title: titles.get(row.post_id) },
    }));
    await decorateComments(items, req.user.id);

    res.json({ items, page, pageSize: COMMENTS_PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

const pinSchema = z.object({
  commentId: z
    .number("Choose a comment.")
    .int("Choose a comment.")
    .positive("Choose a comment."),
});

// Loads the post for the pin routes and checks that the viewer is its author.
// Returns the post row, or sends the right error and returns null.
async function loadPostForPin(req, res) {
  if (!/^\d+$/.test(req.params.postId)) {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }
  const post = await findPostById(Number(req.params.postId));
  if (!post || post.status !== "approved") {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }
  // Only the author of the post. Moderators and admins cannot pin.
  if (post.author_id !== req.user.id) {
    sendError(res, 403, "FORBIDDEN", "Only the author of the post can pin a comment.");
    return null;
  }
  return post;
}

router.put("/posts/:postId/pinned-comment", requireAuth, async (req, res) => {
  try {
    const post = await loadPostForPin(req, res);
    if (!post) return;

    const parsed = pinSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);

    // The comment must be a live comment of THIS post (a reply is fine)
    const comment = await findCommentById(parsed.data.commentId);
    if (!comment || comment.post_id !== post.id || comment.deleted_at !== null) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        commentId: "Choose a comment of this post.",
      });
    }

    // Replaces any earlier pin (one column = one pin).
    // "updated_at = updated_at" keeps the post's own updated_at unchanged, because
    // the moderators' lists sort by it and pinning must not move the post there.
    await db.query(
      "UPDATE posts SET pinned_comment_id = ?, updated_at = updated_at WHERE id = ?",
      [comment.id, post.id]
    );

    res.json({ pinnedCommentId: comment.id });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/posts/:postId/pinned-comment", requireAuth, async (req, res) => {
  try {
    const post = await loadPostForPin(req, res);
    if (!post) return;

    await db.query(
      "UPDATE posts SET pinned_comment_id = NULL, updated_at = updated_at WHERE id = ?",
      [post.id]
    );

    res.status(204).send();
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;