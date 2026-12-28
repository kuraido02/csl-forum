const express = require("express");
const { z } = require("zod");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const formatUser = require("../utils/formatUser");
const { findFullUserById } = require("../utils/users");
const { sendError, sendValidationError } = require("../utils/http");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const { cookieOptions } = require("../utils/cookies");
const { removePostImage } = require("../utils/images");
const formatPost = require("../utils/formatPost");
const { POST_SELECT } = require("../utils/posts");
const { decoratePosts } = require("../utils/decorate");
const optionalAuth = require("../middleware/optionalAuth");

const router = express.Router();

// Where avatars are stored: server/uploads/avatars
const avatarDir = path.join(__dirname, "..", "uploads", "avatars");
fs.mkdirSync(avatarDir, { recursive: true });

// Keep the upload in memory (max 2 MB, one file) so we can check it before saving
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

// Look at the first bytes of the file to find out what it REALLY is.
// Never trust the file name or the type the browser claims.
function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }
  const pngStart = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(pngStart)) {
    return "png";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

// Delete an old avatar file from disk (ignore errors if it's already gone)
function removeAvatarFile(avatarUrl) {
  if (!avatarUrl) return;
  const file = path.join(avatarDir, path.basename(avatarUrl));
  fs.promises.unlink(file).catch(() => {});
}

// Run multer, but report its errors in our JSON error format
function uploadAvatar(req, res, next) {
  upload.single("avatar")(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? "Image must be 2 MB or smaller."
          : "Upload one file in the field named 'avatar'.";
      return sendError(res, 400, "VALIDATION_ERROR", message, { avatar: message });
    }
    next(err);
  });
}

// Text field: trims spaces, limits length, and turns "" into null (clears the field)
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Up to ${max} characters.`)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional();

// "2026-2027": two four-digit years, the second exactly one more than the first
const schoolYearRule = z
  .string("Use the format 2026-2027.")
  .refine((value) => {
    const match = /^(\d{4})-(\d{4})$/.exec(value);
    return match !== null && Number(match[2]) === Number(match[1]) + 1;
  }, "Use the format 2026-2027 (consecutive years).");

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1, "Required.").max(50, "Up to 50 characters.").optional(),
  bio: optionalText(500),
  courseId: z
    .number("Choose a course.")
    .int("Choose a course.")
    .positive("Choose a course.")
    .optional(),
  schoolYear: schoolYearRule.optional(),
  yearLevel: z
    .number("Must be a number.")
    .int("Must be a whole number.")
    .min(1, "Must be 1 to 4.")
    .max(4, "Must be 1 to 4.")
    .optional(),
});

router.patch("/me", requireAuth, async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);

  try {
    // We need the current role and moderator office to apply the rules below
    const current = await findFullUserById(req.user.id);
    if (!current) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");

    // Build "column = ?" only for the fields that will really change
    const sets = [];
    const values = [];
    const add = (column, value) => {
      sets.push(`${column} = ?`);
      values.push(value);
    };

    if (parsed.data.displayName !== undefined) add("display_name", parsed.data.displayName);
    if (parsed.data.bio !== undefined) add("bio", parsed.data.bio);

    if (parsed.data.courseId !== undefined) {
      const [courseRows] = await db.query(
        "SELECT id, department_id FROM courses WHERE id = ?",
        [parsed.data.courseId]
      );
      const course = courseRows[0];
      if (!course) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          courseId: "Choose a valid course.",
        });
      }

      // A President / Vice President can't move to another department's course
      if (
        current.moderator_department_id &&
        current.moderator_department_id !== course.department_id
      ) {
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "You can't change to another department's course while you hold a moderator office."
        );
      }
      add("course_id", course.id);
    }

    // Only students have a school year and year level; for others we ignore them
    if (current.role === "student") {
      if (parsed.data.schoolYear !== undefined) add("school_year", parsed.data.schoolYear);
      if (parsed.data.yearLevel !== undefined) add("year_level", parsed.data.yearLevel);
    }

    if (sets.length === 0) {
      return sendError(res, 400, "VALIDATION_ERROR", "Nothing to update.");
    }

    await db.query(`UPDATE profiles SET ${sets.join(", ")} WHERE user_id = ?`, [
      ...values,
      req.user.id,
    ]);

    const user = await findFullUserById(req.user.id);
    res.json({ user: formatUser(user) });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.get("/:username", optionalAuth, async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.role, u.school_verified_at, u.created_at,
              p.display_name, p.bio, p.avatar_url, p.school_year, p.year_level,
              c.id AS course_id, c.code AS course_code, c.name AS course_name
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       LEFT JOIN courses c ON c.id = p.course_id
       WHERE u.username = ?
         AND u.status <> 'deleted'
         AND u.email_verified_at IS NOT NULL
       LIMIT 1`,
      [req.params.username]
    );
    const row = rows[0];
    if (!row) return sendError(res, 404, "NOT_FOUND", "User not found.");

    // Did the logged-in viewer block this user? Guests are never "blocking" anyone.
    let blockedByMe = false;
    if (req.user) {
      const [blockRows] = await db.query(
        "SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?",
        [req.user.id, row.id]
      );
      blockedByMe = blockRows.length > 0;
    }

    res.json({
      user: {
        id: row.id,
        username: row.username,
        role: row.role,
        schoolVerified: row.school_verified_at !== null,
        createdAt: row.created_at,
        blockedByMe,
        profile: {
          displayName: row.display_name,
          bio: row.bio,
          avatarUrl: row.avatar_url,
          course: row.course_id
            ? { id: row.course_id, code: row.course_code, name: row.course_name }
            : null,
          schoolYear: row.school_year,
          yearLevel: row.year_level,
        },
      },
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.post("/me/avatar", requireAuth, uploadAvatar, async (req, res) => {
  if (!req.file) {
    return sendError(res, 400, "VALIDATION_ERROR", "Choose an image to upload.", {
      avatar: "Choose an image to upload.",
    });
  }

  const type = detectImageType(req.file.buffer);
  if (!type) {
    return sendError(res, 400, "VALIDATION_ERROR", "Only JPEG, PNG or WebP images are allowed.", {
      avatar: "Only JPEG, PNG or WebP images are allowed.",
    });
  }

  const filename = `${req.user.id}-${Date.now()}.${type}`;
  const avatarUrl = `/uploads/avatars/${filename}`;

  try {
    const [rows] = await db.query("SELECT avatar_url FROM profiles WHERE user_id = ?", [
      req.user.id,
    ]);
    const oldUrl = rows[0]?.avatar_url;

    await fs.promises.writeFile(path.join(avatarDir, filename), req.file.buffer);
    await db.query("UPDATE profiles SET avatar_url = ? WHERE user_id = ?", [
      avatarUrl,
      req.user.id,
    ]);

    removeAvatarFile(oldUrl);
    res.json({ avatarUrl });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/me/avatar", requireAuth, async (req, res) => {
  try {
    const [rows] = await db.query("SELECT avatar_url FROM profiles WHERE user_id = ?", [
      req.user.id,
    ]);
    await db.query("UPDATE profiles SET avatar_url = NULL WHERE user_id = ?", [req.user.id]);

    removeAvatarFile(rows[0]?.avatar_url);
    res.status(204).send();
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

const deleteAccountSchema = z.object({
  password: z.string().min(1, "Required."),
});

router.delete("/me", requireAuth, async (req, res) => {
  const parsed = deleteAccountSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);

  let conn;
  try {
    const [rows] = await db.query(
      `SELECT u.password_hash, u.role, p.avatar_url
       FROM users u
       JOIN profiles p ON p.user_id = u.id
       WHERE u.id = ? AND u.status = 'active'`,
      [req.user.id]
    );
    const user = rows[0];
    if (!user) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");

    if (user.role === "admin") {
      return sendError(res, 403, "FORBIDDEN", "Admin accounts can't be deleted here.");
    }

    const passwordOk = await bcrypt.compare(parsed.data.password, user.password_hash);
    if (!passwordOk) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        password: "Password is incorrect.",
      });
    }

    conn = await db.getConnection();
    await conn.beginTransaction();

    await conn.query(
      `UPDATE users
       SET status = 'deleted', deleted_at = NOW(), username = ?, email = ?
       WHERE id = ?`,
      [`deleted_${req.user.id}`, `deleted_${req.user.id}@deleted.local`, req.user.id]
    );
    await conn.query(
      `UPDATE profiles
       SET display_name = '[deleted]', bio = NULL, avatar_url = NULL,
           school_id_number = NULL, program = NULL, year_level = NULL,
           course_id = NULL, school_year = NULL
       WHERE user_id = ?`,
      [req.user.id]
    );
    await conn.query("DELETE FROM email_tokens WHERE user_id = ?", [req.user.id]);

    await conn.query("DELETE FROM school_verification_requests WHERE user_id = ?", [req.user.id]);

    // Vacate the moderator office, if this user holds one
    await conn.query("DELETE FROM department_moderators WHERE user_id = ?", [req.user.id]);

    // Remember the image files of the posts we are about to remove
    const [doomedPosts] = await conn.query(
      `SELECT pi.url AS image_url
       FROM post_images pi
       JOIN posts p ON p.id = pi.post_id
       WHERE p.author_id = ?
         AND p.status IN ('pending', 'rejected')
         AND p.deleted_at IS NULL`,
      [req.user.id]
    );

    // Remove pending and rejected posts (soft delete). Approved posts stay.
    await conn.query(
      `UPDATE posts
       SET deleted_at = NOW()
       WHERE author_id = ?
         AND status IN ('pending', 'rejected')
         AND deleted_at IS NULL`,
      [req.user.id]
    );

    await conn.commit();

    removeAvatarFile(user.avatar_url);
    doomedPosts.forEach((post) => removePostImage(post.image_url));
    res.clearCookie("token", cookieOptions);
    res.status(204).send();
  } catch (err) {
    if (conn) await conn.rollback();
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  } finally {
    if (conn) conn.release();
  }
});

const PROFILE_POSTS_PAGE_SIZE = 20;

// The Posts tab of a profile: approved posts written by that user, newest published first
router.get("/:username/posts", requireAuth, async (req, res) => {
  try {
    // The same rule as the public profile: deleted users and users who have
    // not verified their email do not exist for everyone else
    const [userRows] = await db.query(
      `SELECT id FROM users
       WHERE username = ? AND status <> 'deleted' AND email_verified_at IS NOT NULL
       LIMIT 1`,
      [req.params.username]
    );
    const profileUser = userRows[0];
    if (!profileUser) return sendError(res, 404, "NOT_FOUND", "User not found.");

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    // You blocked this user: their posts are hidden from you, so the tab is empty
    const [blockRows] = await db.query(
      "SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?",
      [req.user.id, profileUser.id]
    );
    if (blockRows.length > 0) {
      return res.json({ items: [], page, pageSize: PROFILE_POSTS_PAGE_SIZE, total: 0 });
    }

    // Only approved posts that are not deleted. Pending and rejected ones never show here.
    const whereSql = "p.author_id = ? AND p.status = 'approved' AND p.deleted_at IS NULL";

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total FROM posts p WHERE ${whereSql}`,
      [profileUser.id]
    );

    const [rows] = await db.query(
      `${POST_SELECT}
       WHERE ${whereSql}
       ORDER BY p.published_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [profileUser.id, PROFILE_POSTS_PAGE_SIZE, (page - 1) * PROFILE_POSTS_PAGE_SIZE]
    );

        const items = rows.map((row) => formatPost(row, { summary: true }));
    await decoratePosts(items, req.user.id, { preview: true });

    res.json({
      items,
      page,
      pageSize: PROFILE_POSTS_PAGE_SIZE,
      total,
    });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;