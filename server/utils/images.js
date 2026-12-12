const fs = require("fs");
const path = require("path");

// Where the files live: server/uploads/posts and server/uploads/comments
const uploadsDir = path.join(__dirname, "..", "uploads");
const postDir = path.join(uploadsDir, "posts");
const commentDir = path.join(uploadsDir, "comments");
fs.mkdirSync(postDir, { recursive: true });
fs.mkdirSync(commentDir, { recursive: true });

// Contract section 14: up to 5 images per post, 5 MB each
const MAX_POST_IMAGES = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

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
  // GIF files start with the text GIF87a or GIF89a
  if (buffer.length >= 6) {
    const start = buffer.subarray(0, 6).toString("ascii");
    if (start === "GIF87a" || start === "GIF89a") return "gif";
  }
  return null;
}

// Delete one file from disk. Errors are ignored (the file may already be gone).
function removeFile(dir, url) {
  if (!url) return;
  fs.promises.unlink(path.join(dir, path.basename(url))).catch(() => {});
}

function removePostImage(url) {
  removeFile(postDir, url);
}

function removeCommentImage(url) {
  removeFile(commentDir, url);
}

module.exports = {
  detectImageType,
  postDir,
  commentDir,
  MAX_POST_IMAGES,
  MAX_IMAGE_BYTES,
  removePostImage,
  removeCommentImage,
};