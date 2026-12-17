const { formatAuthor } = require("./formatPost");

// Turns one database row into the `comment` object from the contract.
// score and myVote come from the votes (Phase 3, round C); until then
// every comment has score 0 and no vote.
function formatComment(row, { pinned = false } = {}) {
  // A deleted comment becomes a PLACEHOLDER: no text, no author, no votes.
  // Only its place in the thread (id, parentId, createdAt) is kept.
  if (row.deleted_at !== null) {
    return {
      id: row.id,
      postId: row.post_id,
      parentId: row.parent_id,
      body: null,
      deleted: true,
      // An admin's deletion is shown as "moderator" (contract, section 8)
      deletedBy: row.deleted_by_role === "author" ? "author" : "moderator",
      pinned: false,
      author: null,
      saved: false,
      images: [],
      score: 0,
      myVote: null,
      createdAt: row.created_at,
    };
  }

  return {
    id: row.id,
    postId: row.post_id,
    parentId: row.parent_id,
    body: row.body,
    deleted: false,
    deletedBy: null,
    pinned,
    author: formatAuthor(row),
    score: Number(row.score ?? 0),
    myVote: null, // filled in by decorateComments() when the viewer is known
    images: [], // filled in by decorateComments() (the comment's image, if any)
    saved: false, // filled in by decorateComments()
    createdAt: row.created_at,
  };
}

module.exports = formatComment;