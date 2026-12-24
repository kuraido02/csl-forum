const express = require("express");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const requireModerator = require("../middleware/requireModerator");
const formatPost = require("../utils/formatPost");
const { formatReview } = formatPost;
const {
  POST_SELECT,
  findPostById,
  findLatestReviews,
  findDepartmentsById,
} = require("../utils/posts");
const { decoratePosts, decorateComments } = require("../utils/decorate");
const { COMMENT_SELECT } = require("../utils/comments");
const formatComment = require("../utils/formatComment");
const { z } = require("zod");
const { sendError, sendValidationError } = require("../utils/http");
const { removeCommentImage } = require("../utils/images");

const router = express.Router();

const PAGE_SIZE = 20;
const POST_STATUSES = ["pending", "approved", "rejected"];

// Loads the post for a moderator route, or sends the right error and returns null.
// A moderator can only reach posts of THEIR department; for any other post we
// answer 404, so they can't tell it exists. Admins can reach every department.
async function loadPostForModerator(req, res) {
  // The id must be a plain number, otherwise there is no such post
  if (!/^\d+$/.test(req.params.id)) {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }

  // findPostById already skips deleted posts
  const row = await findPostById(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }

  if (!req.moderator.isAdmin && row.department_id !== req.moderator.departmentId) {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }

  return row;
}

// The moderation queue. Moderators see their own department only; admins see all.
router.get("/posts", requireAuth, requireModerator, async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    // status defaults to "pending"
    const status =
      req.query.status === undefined || req.query.status === "" ? "pending" : req.query.status;
    if (!POST_STATUSES.includes(status)) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        status: "Use pending, approved or rejected.",
      });
    }

    const where = ["p.status = ?", "p.deleted_at IS NULL"];
    const params = [status];

    if (req.moderator.isAdmin) {
      // Admins see every department and may filter by department code
      const code = req.query.department;
      if (code !== undefined && code !== "") {
        const [deptRows] = await db.query("SELECT id FROM departments WHERE code = ?", [
          String(code),
        ]);
        if (!deptRows[0]) {
          return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
            department: "Unknown department.",
          });
        }
        where.push("p.department_id = ?");
        params.push(deptRows[0].id);
      }
    } else {
      // A moderator ONLY sees posts routed to their own department.
      // The department comes from the database, never from the request.
      where.push("p.department_id = ?");
      params.push(req.moderator.departmentId);
    }
    const whereSql = where.join(" AND ");

    // Pending: oldest first (first come, first served). Others: latest decision first.
    const orderSql =
      status === "pending" ? "p.created_at ASC, p.id ASC" : "p.updated_at DESC, p.id DESC";

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total FROM posts p WHERE ${whereSql}`,
      params
    );

    const [rows] = await db.query(
      `${POST_SELECT}
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );

    const reviews = await findLatestReviews(rows.map((row) => row.id));
    const departments = await findDepartmentsById();

    const items = rows.map((row) =>
      formatPost(row, {
        summary: true,
        department: departments.get(row.department_id),
        review: formatReview(reviews.get(row.id), { includeModerator: true }),
      })
    );
    await decoratePosts(items, req.user.id, { preview: true });

    res.json({ items, page, pageSize: PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// One post for a moderator: the full post with department and latest review.
// Any status can be opened (pending, approved or rejected).
router.get("/posts/:id", requireAuth, requireModerator, async (req, res) => {
  try {
    const row = await loadPostForModerator(req, res);
    if (!row) return;

    const reviews = await findLatestReviews([row.id]);
    const departments = await findDepartmentsById();

    const post = formatPost(row, {
      department: departments.get(row.department_id),
      review: formatReview(reviews.get(row.id), { includeModerator: true }),
    });
    await decoratePosts(post, req.user.id);

    res.json({ post });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// What a moderator may send. The note is optional; "" becomes null.
const decisionSchema = z.object({
  decision: z.enum(["approved", "rejected"], "Use approved or rejected."),
  organizationId: z
    .number("Choose an organization.")
    .int("Choose an organization.")
    .positive("Choose an organization.")
    .optional(),
  note: z
    .string()
    .trim()
    .max(500, "Up to 500 characters.")
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

router.patch("/posts/:id", requireAuth, requireModerator, async (req, res) => {
  try {
    // 1. Can this moderator reach the post at all?
    const row = await loadPostForModerator(req, res);
    if (!row) return;

    // 2. Validate what was sent
    const parsed = decisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const { decision, organizationId } = parsed.data;
    const note = parsed.data.note ?? null;

    // 3. Only pending posts can be reviewed.
    //    There is NO "cannot review your own post" check: moderators may review
    //    their own posts (decided 2026-11-14). The record below keeps it visible.
    if (row.status !== "pending") {
      return sendError(res, 409, "CONFLICT", "This post is not pending.");
    }

    // 4. The reviewer may correct the organization tag
    let newOrganizationId = row.org_id;
    if (organizationId !== undefined) {
      const [orgRows] = await db.query("SELECT id FROM organizations WHERE id = ?", [
        organizationId,
      ]);
      if (!orgRows[0]) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          organizationId: "Choose a valid organization.",
        });
      }
      newOrganizationId = organizationId;
    }

    // published_at is set on the FIRST approval only; later it keeps its value.
    // This text is fixed in our own code, never taken from the client.
    const publishedSql =
      decision === "approved" ? "COALESCE(published_at, NOW())" : "published_at";

    // 5. Save the decision and its record together, or neither
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();

      // "AND status = 'pending'" makes this safe if two moderators click at the same time:
      // only the first update matches; the second one finds nothing to change.
      const [updated] = await conn.query(
        `UPDATE posts
         SET status = ?, organization_id = ?, published_at = ${publishedSql}
         WHERE id = ? AND status = 'pending' AND deleted_at IS NULL`,
        [decision, newOrganizationId, row.id]
      );
      if (updated.affectedRows === 0) {
        await conn.rollback();
        return sendError(res, 409, "CONFLICT", "This post is no longer pending.");
      }

      await conn.query(
        `INSERT INTO post_reviews
           (post_id, reviewer_id, decision, organization_id_before, organization_id_after, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [row.id, req.user.id, decision, row.org_id, newOrganizationId, note]
      );

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    // 6. Send back the post as it is now
    const updatedRow = await findPostById(row.id);
    const reviews = await findLatestReviews([row.id]);
    const departments = await findDepartmentsById();

    const post = formatPost(updatedRow, {
      department: departments.get(updatedRow.department_id),
      review: formatReview(reviews.get(row.id), { includeModerator: true }),
    });
    await decoratePosts(post, req.user.id);

    res.json({ post });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// What a moderator may send when deleting a comment. The reason is optional.
const deleteCommentSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, "Up to 500 characters.")
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

// Delete a comment as a moderator or admin (soft delete).
router.delete("/comments/:id", requireAuth, requireModerator, async (req, res) => {
  // 1. The id must be a plain number, otherwise there is no such comment
  if (!/^\d+$/.test(req.params.id)) {
    return sendError(res, 404, "NOT_FOUND", "Comment not found.");
  }
  const commentId = Number(req.params.id);

  let conn;
  try {
    // 2. Load the comment together with the post it is under
    const [rows] = await db.query(
      `SELECT cm.id, cm.deleted_at,
              p.id AS post_id, p.department_id, p.deleted_at AS post_deleted_at
       FROM comments cm
       JOIN posts p ON p.id = cm.post_id
       WHERE cm.id = ?`,
      [commentId]
    );
    const comment = rows[0];

    // Missing, already deleted, or its post is deleted: 404
    if (!comment || comment.deleted_at !== null || comment.post_deleted_at !== null) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    // 3. The department wall: the POST's department decides, not the writer's course.
    //    Admins pass; for a moderator we answer 404 so they can't tell it exists.
    if (!req.moderator.isAdmin && comment.department_id !== req.moderator.departmentId) {
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    // 4. The optional reason ({} when there is no body at all)
    const parsed = deleteCommentSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const reason = parsed.data.reason ?? null;

    // 5. Delete the comment and clear the pin together, or neither
    conn = await db.getConnection();
    await conn.beginTransaction();

    const [updated] = await conn.query(
      `UPDATE comments
       SET deleted_at = NOW(), deleted_by_user_id = ?, deleted_by_role = ?, deleted_reason = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [req.user.id, req.moderator.isAdmin ? "admin" : "moderator", reason, comment.id]
    );
    if (updated.affectedRows === 0) {
      // Someone deleted it a moment ago
      await conn.rollback();
      return sendError(res, 404, "NOT_FOUND", "Comment not found.");
    }

    // If this comment was the pinned one, remove the pin.
    // "updated_at = updated_at" keeps the post where it is in the moderators' lists.
    await conn.query(
      `UPDATE posts SET pinned_comment_id = NULL, updated_at = updated_at
       WHERE id = ? AND pinned_comment_id = ?`,
      [comment.post_id, comment.id]
    );

    await conn.commit();
    // The image file is not needed any more
    const [images] = await db.query("SELECT url FROM comment_images WHERE comment_id = ?", [
      comment.id,
    ]);
    images.forEach((image) => removeCommentImage(image.url));
    res.status(204).send();
  } catch (err) {
    if (conn) await conn.rollback();
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  } finally {
    if (conn) conn.release();
  }
});

const REPORTS_PAGE_SIZE = 20;

// Same text for the same item: used to find the reports that belong to a row
function reportKey(targetType, postId, commentId) {
  return targetType === "post" ? `post:${postId}` : `comment:${commentId}`;
}

router.get("/reports", requireAuth, requireModerator, async (req, res) => {
  try {
    // ---- 1. Read the query ----
    const status = req.query.status === undefined ? "open" : req.query.status;
    if (status !== "open" && status !== "closed") {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Please fix the highlighted fields.",
          fields: { status: "Status must be open or closed." },
        },
      });
    }
    const pageNumber = Number(req.query.page);
    const page = Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1;
    const offset = (page - 1) * REPORTS_PAGE_SIZE;

    // ---- 2. Which department? A moderator: their own. An admin: all, or ?department=CS ----
    let departmentId = req.moderator.departmentId;
    if (req.moderator.isAdmin) {
      departmentId = null;
      if (req.query.department !== undefined) {
        const [deps] = await db.query("SELECT id FROM departments WHERE code = ?", [
          String(req.query.department),
        ]);
        if (deps.length === 0) {
          return res.status(400).json({
            error: {
              code: "VALIDATION_ERROR",
              message: "Please fix the highlighted fields.",
              fields: { department: "Unknown department." },
            },
          });
        }
        departmentId = deps[0].id;
      }
    }

    // ---- 3. Build the WHERE part ----
    const conditions = [];
    const params = [];
    if (departmentId !== null) {
      conditions.push("r.department_id = ?");
      params.push(departmentId);
    }
    let groupBy;
    let orderBy;
    if (status === "open") {
      conditions.push("r.status = 'open'");
      // only content that can still be seen
      conditions.push("p.status = 'approved' AND p.deleted_at IS NULL");
      conditions.push("(r.target_type = 'post' OR cm.deleted_at IS NULL)");
      groupBy = "r.target_type, r.post_id, r.comment_id, r.department_id";
      orderBy = "first_reported_at ASC, id ASC";
    } else {
      conditions.push("r.status <> 'open'");
      groupBy =
        "r.target_type, r.post_id, r.comment_id, r.department_id, r.decided_by, r.decided_at";
      orderBy = "decided_at DESC, id DESC";
    }
    const fromWhere = `
      FROM reports r
      JOIN posts p ON p.id = r.post_id
      LEFT JOIN comments cm ON cm.id = r.comment_id
      WHERE ${conditions.join(" AND ")}`;

    // ---- 4. Count the rows, then load this page ----
    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total FROM (SELECT 1 ${fromWhere} GROUP BY ${groupBy}) AS g`,
      params
    );

    const [groups] = await db.query(
      `SELECT MIN(r.id) AS id, r.target_type, r.post_id, r.comment_id, r.department_id,
              COUNT(*) AS report_count, MIN(r.created_at) AS first_reported_at,
              MAX(r.status) AS decision_status, MAX(r.decided_at) AS decided_at,
              MAX(r.decided_by) AS decided_by, MAX(r.decision_note) AS decision_note
       ${fromWhere}
       GROUP BY ${groupBy}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, REPORTS_PAGE_SIZE, offset]
    );

    if (groups.length === 0) {
      return res.json({ items: [], page, pageSize: REPORTS_PAGE_SIZE, total });
    }

    // ---- 5. Load the reported posts and comments ----
    const postIds = groups.filter((g) => g.target_type === "post").map((g) => g.post_id);
    const commentIds = groups
      .filter((g) => g.target_type === "comment")
      .map((g) => g.comment_id);
    const allPostIds = [...new Set(groups.map((g) => g.post_id))];

    const postsById = new Map();
    if (postIds.length > 0) {
      const [rows] = await db.query(`${POST_SELECT} WHERE p.id IN (?)`, [postIds]);
      const list = rows.map((row) => formatPost(row, { summary: true }));
      await decoratePosts(list, req.user.id, { preview: true });
      for (const post of list) postsById.set(post.id, post);
    }

    const commentsById = new Map();
    if (commentIds.length > 0) {
      const [rows] = await db.query(`${COMMENT_SELECT} WHERE cm.id IN (?)`, [commentIds]);
      const list = rows.map((row) => formatComment(row));
      await decorateComments(list, req.user.id);
      for (const comment of list) commentsById.set(comment.id, comment);
    }

    // titles of the posts that comments are under, departments, and deciders
    const [titleRows] = await db.query("SELECT id, title FROM posts WHERE id IN (?)", [allPostIds]);
    const titles = new Map(titleRows.map((row) => [row.id, row.title]));

    const [depRows] = await db.query("SELECT id, code, name FROM departments WHERE id IN (?)", [
      [...new Set(groups.map((g) => g.department_id))],
    ]);
    const departments = new Map(depRows.map((row) => [row.id, row]));

    const deciderIds = [...new Set(groups.map((g) => g.decided_by).filter((id) => id))];
    const deciders = new Map();
    if (deciderIds.length > 0) {
      const [rows] = await db.query("SELECT id, username FROM users WHERE id IN (?)", [deciderIds]);
      for (const row of rows) deciders.set(row.id, row);
    }

    // ---- 6. The individual reports (for reasons and details) ----
    const [reportRows] = await db.query(
      `SELECT target_type, post_id, comment_id, reason, details, status, decided_at, created_at
       FROM reports
       WHERE (target_type = 'post' AND post_id IN (?))
          OR (target_type = 'comment' AND comment_id IN (?))
       ORDER BY created_at DESC`,
      [postIds.length > 0 ? postIds : [0], commentIds.length > 0 ? commentIds : [0]]
    );

    // ---- 7. Build the answer ----
    const items = [];
    for (const g of groups) {
      const key = reportKey(g.target_type, g.post_id, g.comment_id);

      // the reports that belong to THIS row
      const mine = reportRows.filter((r) => {
        if (reportKey(r.target_type, r.post_id, r.comment_id) !== key) return false;
        if (status === "open") return r.status === "open";
        return (
          r.status !== "open" &&
          r.decided_at &&
          g.decided_at &&
          new Date(r.decided_at).getTime() === new Date(g.decided_at).getTime()
        );
      });

      const reasons = {};
      const details = [];
      for (const r of mine) {
        reasons[r.reason] = (reasons[r.reason] || 0) + 1;
        if (r.details && details.length < 5) details.push(r.details);
      }

      let post = null;
      let comment = null;
      if (g.target_type === "post") {
        post = postsById.get(g.post_id) || null;
        if (!post) continue; // the post is gone: skip the row
      } else {
        const found = commentsById.get(g.comment_id);
        if (!found) continue;
        comment = { ...found, post: { id: g.post_id, title: titles.get(g.post_id) || null } };
      }

      const item = {
        id: g.id,
        targetType: g.target_type,
        post,
        comment,
        department: departments.get(g.department_id) || null,
        reportCount: Number(g.report_count),
        reasons,
        details,
        firstReportedAt: g.first_reported_at,
      };

      if (status === "closed") {
        item.decision = g.decision_status === "removed" ? "removed" : "dismissed";
        item.decidedBy = deciders.get(g.decided_by) || null;
        item.decidedAt = g.decided_at;
        item.note = g.decision_note || null;
      }

      items.push(item);
    }

    res.json({ items, page, pageSize: REPORTS_PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: { code: "SERVER_ERROR", message: "Something went wrong." } });
  }
});

// What a moderator may send when deciding a report. The note is optional; "" becomes null.
const reportDecisionSchema = z.object({
  decision: z.enum(["remove", "dismiss"], "Use remove or dismiss."),
  note: z
    .string()
    .trim()
    .max(500, "Up to 500 characters.")
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

router.patch("/reports/:id", requireAuth, requireModerator, async (req, res) => {
  let conn;
  try {
    // 1. The id must be a plain number, and the report must exist
    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Report not found.");
    }
    const [reportRows] = await db.query(
      `SELECT id, target_type, post_id, comment_id, department_id, status
       FROM reports WHERE id = ?`,
      [Number(req.params.id)]
    );
    const report = reportRows[0];
    if (!report) {
      return sendError(res, 404, "NOT_FOUND", "Report not found.");
    }

    // 2. The department wall: the report's department (the post's department).
    //    Admins pass; for a moderator we answer 404 so they can't tell it exists.
    if (!req.moderator.isAdmin && report.department_id !== req.moderator.departmentId) {
      return sendError(res, 404, "NOT_FOUND", "Report not found.");
    }

    // 3. Only open reports can be decided
    if (report.status !== "open") {
      return sendError(res, 409, "CONFLICT", "This report is already closed.");
    }

    // 4. Validate what was sent
    const parsed = reportDecisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const decision = parsed.data.decision;
    const note = parsed.data.note ?? null;

    // 5. The content must still be visible (approved post, live comment)
    const post = await findPostById(report.post_id);
    if (!post || post.status !== "approved") {
      return sendError(res, 409, "CONFLICT", "This content is no longer available.");
    }
    if (report.target_type === "comment") {
      const [commentRows] = await db.query("SELECT id, deleted_at FROM comments WHERE id = ?", [
        report.comment_id,
      ]);
      if (!commentRows[0] || commentRows[0].deleted_at !== null) {
        return sendError(res, 409, "CONFLICT", "This content is no longer available.");
      }
    }

    // 6. Removing a POST sends it back to the author as rejected, so a note is required
    if (decision === "remove" && report.target_type === "post" && note === null) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        note: "Write a note: the author will read it.",
      });
    }

    // 7. Everything below happens together, or not at all
    conn = await db.getConnection();
    await conn.beginTransaction();

    // 7a. Close ALL open reports of this same item.
    //     This text is fixed in our own code, never taken from the client.
    const itemSql =
      report.target_type === "post"
        ? "target_type = 'post' AND post_id = ?"
        : "target_type = 'comment' AND comment_id = ?";
    const itemId = report.target_type === "post" ? report.post_id : report.comment_id;

    const [closed] = await conn.query(
      `UPDATE reports
       SET status = ?, decided_by = ?, decided_at = NOW(), decision_note = ?
       WHERE status = 'open' AND ${itemSql}`,
      [decision === "remove" ? "removed" : "dismissed", req.user.id, note, itemId]
    );
    if (closed.affectedRows === 0) {
      // Another moderator decided a moment ago
      await conn.rollback();
      return sendError(res, 409, "CONFLICT", "This report is already closed.");
    }

    // 7b. If the decision is "remove", act on the content
    if (decision === "remove" && report.target_type === "comment") {
      // Same logic as Round D (moderator deletes a comment)
      const [deleted] = await conn.query(
        `UPDATE comments
         SET deleted_at = NOW(), deleted_by_user_id = ?, deleted_by_role = ?, deleted_reason = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [req.user.id, req.moderator.isAdmin ? "admin" : "moderator", note, report.comment_id]
      );
      if (deleted.affectedRows === 0) {
        await conn.rollback();
        return sendError(res, 409, "CONFLICT", "This content is no longer available.");
      }
      // If this comment was the pinned one, remove the pin
      await conn.query(
        `UPDATE posts SET pinned_comment_id = NULL, updated_at = updated_at
         WHERE id = ? AND pinned_comment_id = ?`,
        [report.post_id, report.comment_id]
      );
    }

    if (decision === "remove" && report.target_type === "post") {
      // The post goes back to the author as rejected, with the note
      const [rejected] = await conn.query(
        `UPDATE posts SET status = 'rejected'
         WHERE id = ? AND status = 'approved' AND deleted_at IS NULL`,
        [post.id]
      );
      if (rejected.affectedRows === 0) {
        await conn.rollback();
        return sendError(res, 409, "CONFLICT", "This content is no longer available.");
      }
      await conn.query(
        `INSERT INTO post_reviews
           (post_id, reviewer_id, decision, organization_id_before, organization_id_after, note)
         VALUES (?, ?, 'rejected', ?, ?, ?)`,
        [post.id, req.user.id, post.org_id, post.org_id, note]
      );
    }

    await conn.commit();

    // 8. A removed comment's image file is not needed any more
    if (decision === "remove" && report.target_type === "comment") {
      const [images] = await db.query("SELECT url FROM comment_images WHERE comment_id = ?", [
        report.comment_id,
      ]);
      images.forEach((image) => removeCommentImage(image.url));
    }

    res.json({
      closed: closed.affectedRows,
      decision: decision === "remove" ? "removed" : "dismissed",
    });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  } finally {
    if (conn) conn.release();
  }
});

module.exports = router;