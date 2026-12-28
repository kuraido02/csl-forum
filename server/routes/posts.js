const express = require("express");
const multer = require("multer");
const { z } = require("zod");
const db = require("../db");
const requireAuth = require("../middleware/requireAuth");
const formatPost = require("../utils/formatPost");
const { POST_SELECT, findPostById, findLatestReviews } = require("../utils/posts");
const { formatReview } = formatPost;
const { findFullUserById } = require("../utils/users");
const { sendError, sendValidationError } = require("../utils/http");
const fs = require("fs");
const path = require("path");
const {
  detectImageType,
  postDir,
  removePostImage,
  MAX_POST_IMAGES,
  MAX_IMAGE_BYTES,
} = require("../utils/images");
const { postLimiter } = require("../middleware/rateLimiters");
const { decoratePosts } = require("../utils/decorate");
const { notBlockedSql } = require("../utils/blocks");

const router = express.Router();

// Keep the uploads in memory (up to 5 files, 5 MB each) so we can check them before saving
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: MAX_POST_IMAGES },
});

// Reads the text fields AND the optional files in the field named "images".
// Multer errors are reported in our JSON error format.
function readPostForm(req, res, next) {
  upload.array("images", MAX_POST_IMAGES)(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? "Each image must be 5 MB or smaller."
          : `Upload up to ${MAX_POST_IMAGES} images in the field named 'images'.`;
      return sendError(res, 400, "VALIDATION_ERROR", message, { images: message });
    }
    next(err);
  });
}

// Checks that every uploaded file really is an image (first bytes, not the name).
// Returns the list of types, or sends the 400 and returns null.
function readImageTypes(files, res) {
  const types = [];
  for (const file of files) {
    const type = detectImageType(file.buffer);
    if (!type) {
      const message = "Only JPEG, PNG, WebP or GIF images are allowed.";
      sendError(res, 400, "VALIDATION_ERROR", message, { images: message });
      return null;
    }
    types.push(type);
  }
  return types;
}

// Text field: trims spaces, limits length, and turns "" into null
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Up to ${max} characters.`)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional();

// A link must be a full http:// or https:// address
function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

const linkUrlRule = z
  .string()
  .trim()
  .max(2048, "Up to 2048 characters.")
  .refine(
    (value) => value === "" || isHttpUrl(value),
    "Enter a full link starting with http:// or https://"
  )
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

const createPostSchema = z.object({
  title: z.string("Required.").trim().min(1, "Required.").max(200, "Up to 200 characters."),
  // Form fields always arrive as text, so "5" must become the number 5
  organizationId: z.coerce
    .number("Choose an organization.")
    .int("Choose an organization.")
    .positive("Choose an organization."),
  body: optionalText(10000),
  linkUrl: linkUrlRule,
});

router.post("/", requireAuth, postLimiter, readPostForm, async (req, res) => {
  try {
    // 1. Who is posting? Check the posting rules before anything else
    const author = await findFullUserById(req.user.id);
    if (!author) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");

    if (!author.school_verified_at) {
      return sendError(
        res,
        403,
        "SCHOOL_NOT_VERIFIED",
        "Your school ID must be verified before you can post."
      );
    }
    if (!author.course_id) {
      return sendError(
        res,
        403,
        "PROFILE_INCOMPLETE",
        "Choose your course in your profile before posting."
      );
    }

    // 2. Validate the form fields
    const parsed = createPostSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);

    const { title, organizationId } = parsed.data;
    const body = parsed.data.body ?? null;
    const linkUrl = parsed.data.linkUrl ?? null;

    const files = req.files ?? [];

    // A post needs some content: text, a link, or an image
    if (!body && !linkUrl && files.length === 0) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        body: "Add some text, a link or an image.",
      });
    }

    // Every file must REALLY be an image
    const types = readImageTypes(files, res);
    if (!types) return;

    // 3. The organization tag must be one of the real five
    const [orgRows] = await db.query("SELECT id FROM organizations WHERE id = ?", [
      organizationId,
    ]);
    if (!orgRows[0]) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        organizationId: "Choose a valid organization.",
      });
    }

    // 4. The moderating department comes from the AUTHOR'S COURSE.
    //    Never from the organization tag, never from the client.
    const [courseRows] = await db.query("SELECT department_id FROM courses WHERE id = ?", [
      author.course_id,
    ]);
    const departmentId = courseRows[0].department_id;

    // 5. Save the post and its images together, or neither.
    // status is not set here: the table default is 'pending'.
    const conn = await db.getConnection();
    const savedFiles = [];
    try {
      await conn.beginTransaction();

      const [result] = await conn.query(
        `INSERT INTO posts (author_id, department_id, organization_id, title, body, link_url)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [author.id, departmentId, organizationId, title, body, linkUrl]
      );

      const urls = [];
      for (let i = 0; i < files.length; i++) {
        // The file name starts with the post id, then the time and the image number
        const filename = `${result.insertId}-${Date.now()}-${i + 1}.${types[i]}`;
        const filePath = path.join(postDir, filename);
        await fs.promises.writeFile(filePath, files[i].buffer);
        savedFiles.push(filePath);

        const url = `/uploads/posts/${filename}`;
        await conn.query(
          "INSERT INTO post_images (post_id, url, sort_order) VALUES (?, ?, ?)",
          [result.insertId, url, i + 1]
        );
        urls.push(url);
      }

      // The old column keeps the FIRST image (the old screens still read it)
      if (urls.length > 0) {
        await conn.query("UPDATE posts SET image_url = ? WHERE id = ?", [
          urls[0],
          result.insertId,
        ]);
      }

      await conn.commit();

      const row = await findPostById(result.insertId);
      const post = formatPost(row, { review: null });
      await decoratePosts(post, req.user.id);
      res.status(201).json({ post });
    } catch (err) {
      await conn.rollback();
      // The database says "no post", so the files must not stay on disk either
      savedFiles.forEach((file) => fs.promises.unlink(file).catch(() => {}));
      throw err;
    } finally {
      conn.release();
    }
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

const PAGE_SIZE = 20;

// The homepage can be sorted two ways. "new" is the default.
const FEED_SORTS = ["new", "popular"];
// "popular" only looks at posts published in the last 7 days (group decision 2026-12-10)
const POPULAR_DAYS = 7;

// The homepage list: approved posts from everyone, newest published first
router.get("/", requireAuth, async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    // ?sort=new (default) or ?sort=popular
    const sort =
      req.query.sort === undefined || req.query.sort === "" ? "new" : req.query.sort;
    if (!FEED_SORTS.includes(sort)) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        sort: "Use new or popular.",
      });
    }

    const where = ["p.status = 'approved'", "p.deleted_at IS NULL"];
    const params = [];

    // Optional filter by organization code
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
    
    // Popular only covers posts published in the last 7 days.
    // POPULAR_DAYS is our own number, never taken from the request.
    if (sort === "popular") {
      where.push(`p.published_at >= NOW() - INTERVAL ${POPULAR_DAYS} DAY`);
    }

    // Posts of users the viewer blocked are hidden
    where.push(notBlockedSql("p.author_id"));
    params.push(req.user.id);

    const whereSql = where.join(" AND ");

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total FROM posts p WHERE ${whereSql}`,
      params
    );

    // Fixed text from our own code, never from the client
    const orderSql =
      sort === "popular"
        ? "score DESC, comment_count DESC, p.published_at DESC, p.id DESC"
        : "p.published_at DESC, p.id DESC";

    const [rows] = await db.query(
      `${POST_SELECT}
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );

    const items = rows.map((row) => formatPost(row, { summary: true }));
    await decoratePosts(items, req.user.id, { preview: true, hideBlocked: true });
    res.json({ items, page, pageSize: PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

const POST_STATUSES = ["pending", "approved", "rejected"];

// The author's own posts: every status, newest first, with the latest review
router.get("/mine", requireAuth, async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    const where = ["p.author_id = ?", "p.deleted_at IS NULL"];
    const params = [req.user.id];

    // Optional filter by status
    const status = req.query.status;
    if (status !== undefined && status !== "") {
      if (!POST_STATUSES.includes(status)) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          status: "Use pending, approved or rejected.",
        });
      }
      where.push("p.status = ?");
      params.push(status);
    }
    const whereSql = where.join(" AND ");

    const [[{ total }]] = await db.query(
      `SELECT COUNT(*) AS total FROM posts p WHERE ${whereSql}`,
      params
    );

    const [rows] = await db.query(
      `${POST_SELECT}
       WHERE ${whereSql}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );

    // One query for the latest review of every post on this page
    const reviews = await findLatestReviews(rows.map((row) => row.id));

    const items = rows.map((row) =>
      formatPost(row, { summary: true, review: formatReview(reviews.get(row.id)) })
    );
    await decoratePosts(items, req.user.id, { preview: true });
    res.json({ items, page, pageSize: PAGE_SIZE, total });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// One post. Visibility rules: see "Who can see a post" in the contract.
router.get("/:id", requireAuth, async (req, res) => {
  try {
    // The id must be a plain number, otherwise there is no such post
    if (!/^\d+$/.test(req.params.id)) {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }

    const row = await findPostById(Number(req.params.id));
    if (!row) return sendError(res, 404, "NOT_FOUND", "Post not found.");

    const viewer = await findFullUserById(req.user.id);
    if (!viewer) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");

    const isAuthor = viewer.id === row.author_id;
    const isAdmin = viewer.role === "admin";
    // A moderator only counts for posts of THEIR department
    const isModerator = viewer.moderator_department_id === row.department_id;
    const isStaff = isAdmin || isModerator;

    // pending and rejected posts: author, department moderators and admins only.
    // Everyone else gets 404, so they can't even tell the post exists.
    if (row.status !== "approved" && !isAuthor && !isStaff) {
      return sendError(res, 404, "NOT_FOUND", "Post not found.");
    }

    const extras = {};

    // The latest review is for the author and the staff; only staff see who decided
    if (isAuthor || isStaff) {
      const reviews = await findLatestReviews([row.id]);
      extras.review = formatReview(reviews.get(row.id), { includeModerator: isStaff });
    }

    // The responsible department is for the staff only
    if (isStaff) {
      const [deptRows] = await db.query(
        "SELECT id, code, name FROM departments WHERE id = ?",
        [row.department_id]
      );
      extras.department = deptRows[0];
    }

    const post = formatPost(row, extras);
    await decoratePosts(post, req.user.id);
    res.json({ post });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

// Loads a post for author-only actions (edit and delete).
// Returns the post row, or sends the right error and returns null.
async function loadOwnPost(req, res) {
  if (!/^\d+$/.test(req.params.id)) {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }

  const row = await findPostById(Number(req.params.id));
  if (!row) {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
    return null;
  }

  if (row.author_id === req.user.id) return row;

  // Not the author. If they are allowed to SEE the post it is 403;
  // if they are not, we pretend it does not exist (404).
  let canSee = row.status === "approved";
  if (!canSee) {
    const viewer = await findFullUserById(req.user.id);
    canSee =
      Boolean(viewer) &&
      (viewer.role === "admin" || viewer.moderator_department_id === row.department_id);
  }

  if (canSee) {
    sendError(res, 403, "FORBIDDEN", "You can only change your own posts.");
  } else {
    sendError(res, 404, "NOT_FOUND", "Post not found.");
  }
  return null;
}

// Every field is optional: send only what you want to change
const updatePostSchema = z.object({
  title: z.string().trim().min(1, "Required.").max(200, "Up to 200 characters.").optional(),
  organizationId: z.coerce
    .number("Choose an organization.")
    .int("Choose an organization.")
    .positive("Choose an organization.")
    .optional(),
  body: optionalText(10000),
  linkUrl: linkUrlRule,
});

router.patch("/:id", requireAuth, readPostForm, async (req, res) => {
  try {
    // 1. Is it the author's own post?
    const row = await loadOwnPost(req, res);
    if (!row) return;

    // 2. The same posting rules as creating a post
    const author = await findFullUserById(req.user.id);
    if (!author) return sendError(res, 401, "UNAUTHENTICATED", "Please log in.");
    if (!author.school_verified_at) {
      return sendError(
        res,
        403,
        "SCHOOL_NOT_VERIFIED",
        "Your school ID must be verified before you can post."
      );
    }
    if (!author.course_id) {
      return sendError(
        res,
        403,
        "PROFILE_INCOMPLETE",
        "Choose your course in your profile before posting."
      );
    }

    // 3. Validate the fields that were sent
    const parsed = updatePostSchema.safeParse(req.body ?? {});
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const { title, organizationId, body, linkUrl } = parsed.data;
    const files = req.files ?? [];

    // removeImageIds: "41,42", or the field repeated. Turn it into a list of numbers.
    const rawIds = req.body?.removeImageIds;
    const idParts = (Array.isArray(rawIds) ? rawIds : rawIds === undefined ? [] : [rawIds])
      .flatMap((value) => String(value).split(","))
      .map((value) => value.trim())
      .filter((value) => value !== "");
    if (!idParts.every((value) => /^\d+$/.test(value))) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        removeImageIds: "Use image ids like 41,42.",
      });
    }
    const removeIds = [...new Set(idParts.map(Number))];

    const hasChange =
      title !== undefined ||
      organizationId !== undefined ||
      body !== undefined ||
      linkUrl !== undefined ||
      removeIds.length > 0 ||
      files.length > 0;
    if (!hasChange) {
      return sendError(res, 400, "VALIDATION_ERROR", "Nothing to update.");
    }

    // 4. New files must really be images
    const types = readImageTypes(files, res);
    if (!types) return;

    // 5. A new organization tag must be one of the real five
    if (organizationId !== undefined) {
      const [orgRows] = await db.query("SELECT id FROM organizations WHERE id = ?", [
        organizationId,
      ]);
      if (!orgRows[0]) {
        return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
          organizationId: "Choose a valid organization.",
        });
      }
    }

    // 6. The images the post has now, and what will be left after this edit
    const [currentImages] = await db.query(
      "SELECT id, url, sort_order FROM post_images WHERE post_id = ? ORDER BY sort_order, id",
      [row.id]
    );
    const currentIds = currentImages.map((image) => image.id);
    if (!removeIds.every((id) => currentIds.includes(id))) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        removeImageIds: "One of the ids is not an image of this post.",
      });
    }
    const removedImages = currentImages.filter((image) => removeIds.includes(image.id));
    const keptImages = currentImages.filter((image) => !removeIds.includes(image.id));

    if (keptImages.length + files.length > MAX_POST_IMAGES) {
      const message = `A post can have at most ${MAX_POST_IMAGES} images.`;
      return sendError(res, 400, "VALIDATION_ERROR", message, { images: message });
    }

    // What will the post look like AFTER the edit?
    // (a field that was not sent keeps its current value)
    const finalTitle = title !== undefined ? title : row.title;
    const finalBody = body !== undefined ? body : row.body;
    const finalLink = linkUrl !== undefined ? linkUrl : row.link_url;
    const finalOrganizationId = organizationId !== undefined ? organizationId : row.org_id;

    // The post must still have some content
    if (!finalBody && !finalLink && keptImages.length + files.length === 0) {
      return sendError(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields.", {
        body: "A post needs text, a link or an image.",
      });
    }

    // 7. The moderating department is decided AGAIN from the author's course now
    const [courseRows] = await db.query("SELECT department_id FROM courses WHERE id = ?", [
      author.course_id,
    ]);
    const departmentId = courseRows[0].department_id;

    // 8. Save everything together, or nothing
    const conn = await db.getConnection();
    const newFiles = [];
    try {
      await conn.beginTransaction();

      await conn.query(
        `UPDATE posts
         SET title = ?, body = ?, link_url = ?, organization_id = ?,
             department_id = ?, status = 'pending'
         WHERE id = ?`,
        [finalTitle, finalBody, finalLink, finalOrganizationId, departmentId, row.id]
      );

      if (removeIds.length > 0) {
        await conn.query("DELETE FROM post_images WHERE post_id = ? AND id IN (?)", [
          row.id,
          removeIds,
        ]);
      }

      // New images go after the ones that stay
      const lastOrder = keptImages.reduce((max, image) => Math.max(max, image.sort_order), 0);
      for (let i = 0; i < files.length; i++) {
        const filename = `${row.id}-${Date.now()}-${i + 1}.${types[i]}`;
        const filePath = path.join(postDir, filename);
        await fs.promises.writeFile(filePath, files[i].buffer);
        newFiles.push(filePath);

        await conn.query(
          "INSERT INTO post_images (post_id, url, sort_order) VALUES (?, ?, ?)",
          [row.id, `/uploads/posts/${filename}`, lastOrder + i + 1]
        );
      }

      // The old column keeps the first image (or becomes empty)
      await conn.query(
        `UPDATE posts
         SET image_url = (SELECT url FROM post_images WHERE post_id = ? ORDER BY sort_order, id LIMIT 1)
         WHERE id = ?`,
        [row.id, row.id]
      );

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      newFiles.forEach((file) => fs.promises.unlink(file).catch(() => {}));
      throw err;
    } finally {
      conn.release();
    }

    // The save worked, so the removed image files are not needed any more
    removedImages.forEach((image) => removePostImage(image.url));

    // 9. Send back the updated post with its latest review (if any)
    const updated = await findPostById(row.id);
    const reviews = await findLatestReviews([row.id]);
    const post = formatPost(updated, { review: formatReview(reviews.get(row.id)) });
    await decoratePosts(post, req.user.id);
    res.json({ post });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const row = await loadOwnPost(req, res);
    if (!row) return;

    // Soft delete: the record stays, but nobody can see the post any more
    await db.query("UPDATE posts SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL", [
      row.id,
    ]);

    // The image files are not needed any more (the rows stay with the soft-deleted post)
    const [images] = await db.query("SELECT url FROM post_images WHERE post_id = ?", [row.id]);
    images.forEach((image) => removePostImage(image.url));

    res.status(204).send();
  } catch (err) {
    console.error(err);
    sendError(res, 500, "SERVER_ERROR", "Something went wrong.");
  }
});

module.exports = router;