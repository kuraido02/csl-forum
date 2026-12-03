const { formatAuthor } = require("./formatPost");

// Turns one database row into the `comment` object from the contract.
// score and myVote come from the votes (Phase 3, round C); until then
// every comment has score 0 and no vote.
function formatComment(row, { score = 0, myVote = null } = {}) {
  return {
    id: row.id,
    postId: row.post_id,
    parentId: row.parent_id,
    body: row.body,
    deleted: false,
    deletedBy: null,
    author: formatAuthor(row),
    score,
    myVote,
    createdAt: row.created_at,
  };
}

module.exports = formatComment;