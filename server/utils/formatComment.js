const { formatAuthor } = require("./formatPost");

// Turns one database row into the `comment` object from the contract.
// score and myVote come from the votes (Phase 3, round C); until then
// every comment has score 0 and no vote.
function formatComment(row, { score = 0, myVote = null } = {}) {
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
    pinned: false, // pinning comes in round B6
    author: formatAuthor(row),
    score,
    myVote,
    createdAt: row.created_at,
  };
}

module.exports = formatComment;