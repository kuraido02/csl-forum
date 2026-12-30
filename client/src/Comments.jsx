import "./Comments.css";
import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  getComments, addComment, updateComment, deleteComment, pinComment, unpinComment,
  removeComment, canModerate, isAdmin,
} from "./auth";
import { Author } from "./PostParts";
import VoteButtons from "./VoteButtons";
import useImageList from "./useImageList";
import Gallery from "./Gallery";
import SaveButton from "./SaveButton";
import { ReportButton } from "./ReportDialog";

const MAX_DEPTH = 6;      // the contract: replies go at most 6 levels deep
const MAX_LENGTH = 2000;  // the contract: a comment has 1 to 2000 characters

// "just now", "5m ago", "3h ago", "2d ago", or the date after a week.
function timeAgo(iso) {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + "m ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  if (days < 7) return days + "d ago";
  return new Date(iso).toLocaleDateString();
}

// The first part of a text, for the "in reply to" line.
function snippet(text) {
  return text.length > 120 ? text.slice(0, 120) + "…" : text;
}

// Shows an error from the server, with a helpful link when it is about verification.
function ErrorNote({ error }) {
  if (!error) return null;
  const text =
    error.code === "RATE_LIMITED"
      ? "You reached the limit of 30 comments per hour. Please try again later."
      : error.message;
  return (
    <div className="cm-error">
      <p>{text}</p>
      {error.code === "SCHOOL_NOT_VERIFIED" && (
        <p><Link to="/school">Verify your school account</Link>, then try again.</p>
      )}
    </div>
  );
}

// A box to write a comment, a reply, or an edit.
// onSubmit(body, imageFile) must do the work and throw the server's error if it fails.
// withPicture = show the "Picture" button (not when editing: a picture can't be changed).
// allowEmpty = the text may be empty (editing a comment that has a picture).
function CommentForm({
  placeholder, initialText = "", submitLabel, onSubmit, onCancel, autoFocus,
  withPicture = true, allowEmpty = false,
}) {
  const [text, setText] = useState(initialText);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const picture = useImageList(1, "A comment can have one picture.");
  const chosen = picture.items[0] || null;

  async function handleSubmit(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body && !chosen && !allowEmpty) {
      setError({ code: "VALIDATION_ERROR", message: "Write something or add a picture." });
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onSubmit(body, chosen ? chosen.file : null);
      setText(""); // a new comment clears the box; reply and edit forms close themselves
      picture.clear();
    } catch (err) {
      // fields.body, fields.image or fields.parentId carry the server's reason
      setError({
        ...err,
        message: err.fields?.body || err.fields?.image || err.fields?.parentId || err.message,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="cm-form" onSubmit={handleSubmit}>
      <textarea value={text} rows={3} maxLength={MAX_LENGTH} placeholder={placeholder}
        autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} />

      {withPicture && (
        <div className="cm-attach">
          {chosen ? (
            <div className="cm-chosen">
              <img src={chosen.url} alt="Your picture" />
              <button type="button" className="cm-x" aria-label="Remove picture"
                onClick={() => picture.remove(chosen.key)}>×</button>
            </div>
          ) : (
            <label className="cm-attach-btn">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <circle cx="9" cy="10" r="1.5" />
                <path d="M21 16l-5-5-8 8" />
              </svg>
              Picture
              <input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => { picture.add(e.target.files); e.target.value = ""; }} />
            </label>
          )}
          {picture.error && <small className="cm-attach-error">{picture.error}</small>}
        </div>
      )}

      <div className="cm-form-foot">
        <small>{text.length}/{MAX_LENGTH}</small>
        <div className="cm-actions">
          {onCancel && (
            <button type="button" className="btn outline" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
          )}
          <button className="btn" disabled={busy}>{busy ? "Sending..." : submitLabel}</button>
        </div>
      </div>
      <ErrorNote error={error} />
    </form>
  );
}

// One comment and, below it, its replies (the function calls itself for each reply).
function CommentItem({ comment, depth, childrenByParent, ctx }) {
  const { user, post, reload } = ctx;

  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removing, setRemoving] = useState(false); // the moderator's "Remove" form is open
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // The replies of this comment. After level 4 they stop indenting (more room on phones).
  const replies = childrenByParent.get(comment.id) || [];
  const repliesView = replies.length > 0 && (
    <div className={"cm-children" + (depth >= 4 ? " flat" : "")}>
      {replies.map((c) => (
        <CommentItem key={c.id} comment={c} depth={depth + 1}
          childrenByParent={childrenByParent} ctx={ctx} />
      ))}
    </div>
  );

  // A comment by someone you blocked: the server sends it with no text and no author.
  // The replies under it stay in place.
  if (comment.blocked) {
    return (
      <div className="cm-thread" id={"comment-" + comment.id}>
        <p className="cm-deleted">Comment hidden (you blocked this user)</p>
        {repliesView}
      </div>
    );
  }

  // A deleted comment that still has replies: a placeholder keeps the thread's shape.
  if (comment.deleted) {
    return (
      <div className="cm-thread" id={"comment-" + comment.id}>
        <p className="cm-deleted">
          {comment.deletedBy === "moderator" ? "Removed by a moderator" : "Deleted by the author"}
        </p>
        {repliesView}
      </div>
    );
  }

  const canWrite = user.schoolVerified;
  const hasPicture = Array.isArray(comment.images) && comment.images.length > 0;
  const mine = comment.author && comment.author.id === user.id;
  const iAmPostAuthor = post.author && post.author.id === user.id;
  const byPostAuthor = comment.author && post.author && comment.author.id === post.author.id;

  // Moderators and admins can remove other people's comments. A moderator only reaches
  // posts of their own department: when the post tells us its department and it is not
  // theirs, the button is hidden. The server has the last word (it answers 404 otherwise).
  const myDepartmentId = user.moderator?.department?.id;
  const canRemove =
    canModerate(user) && !mine &&
    (isAdmin(user) || !post.department || post.department.id === myDepartmentId);

  async function handleReply(body, file) {
    await addComment(post.id, body, comment.id, file);
    setReplying(false);
    await reload();
  }

  async function handleEdit(body) {
    await updateComment(comment.id, body);
    setEditing(false);
    await reload();
  }

  // Delete and pin do not use a form, so they handle their own errors.
  async function run(action) {
    setError(null);
    setBusy(true);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  // The moderator's removal. On an error the form stays open, so nothing typed is lost.
  async function handleRemove() {
    setError(null);
    setBusy(true);
    try {
      await removeComment(comment.id, reason.trim());
      setRemoving(false);
      setReason("");
      await reload();
    } catch (err) {
      setError(
        err.code === "NOT_FOUND"
          ? { ...err, message: "This comment can't be removed. It may already be gone, or its post belongs to another department." }
          : err
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cm-thread" id={"comment-" + comment.id}>
      <div className="cm-comment">
        <div className="fd-meta">
          <Author author={comment.author} />
          {byPostAuthor && <span className="cm-badge">Post author</span>}
          <span>•</span>
          <span title={new Date(comment.createdAt).toLocaleString()}>
            {timeAgo(comment.createdAt)}
          </span>
          {comment.pinned && <span className="cm-badge pin">📌 Pinned</span>}
        </div>

        {editing ? (
          <CommentForm initialText={comment.body} submitLabel="Save" autoFocus
            withPicture={false} allowEmpty={hasPicture}
            onSubmit={handleEdit} onCancel={() => setEditing(false)} />
        ) : (
          <>
            {comment.body && <p className="cm-body">{comment.body}</p>}
            {hasPicture && (
              <div className="cm-pic"><Gallery images={comment.images} /></div>
            )}
          </>
        )}

        {!editing && !confirmDelete && !removing && (
          <div className="cm-row">
            <VoteButtons kind="comments" id={comment.id} small
              score={comment.score} myVote={comment.myVote}
              disabledReason={
                !canWrite ? "Verify your school account to vote."
                : mine ? "You can't vote on your own comment."
                : ""
              } />
            {canWrite && depth < MAX_DEPTH && (
              <button type="button" className="cm-link" onClick={() => setReplying(!replying)}>
                Reply
              </button>
            )}
            {mine && (
              <button type="button" className="cm-link" onClick={() => setEditing(true)}>Edit</button>
            )}
            {mine && (
              <button type="button" className="cm-link" onClick={() => setConfirmDelete(true)}>
                Delete
              </button>
            )}
            {iAmPostAuthor && (
              <button type="button" className="cm-link" disabled={busy}
                onClick={() => run(() => comment.pinned
                  ? unpinComment(post.id)
                  : pinComment(post.id, comment.id))}>
                {comment.pinned ? "Unpin" : "Pin"}
              </button>
            )}
            {canRemove && (
              <button type="button" className="cm-link" onClick={() => setRemoving(true)}>
                Remove
              </button>
            )}

            {!mine && <ReportButton kind="comments" id={comment.id} asLink />}

            {typeof comment.saved === "boolean" && (
              <SaveButton kind="comments" id={comment.id} small saved={comment.saved}
                blockedReason={!canWrite ? "Verify your school account to save." : ""} />
            )}
          </div>
        )}

        {confirmDelete && (
          <div className="cm-confirm">
            <span>Delete this comment? The replies stay.</span>
            <div className="cm-actions">
              <button type="button" className="btn danger" disabled={busy}
                onClick={() => run(() => deleteComment(comment.id))}>
                {busy ? "Deleting..." : "Yes, delete"}
              </button>
              <button type="button" className="btn outline" disabled={busy}
                onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {removing && (
          <div className="cm-confirm">
            <span>
              Remove this comment as a moderator? The text and the author's name are
              hidden, and the replies stay.
            </span>
            <textarea className="cm-reason" rows={2} maxLength={500} value={reason}
              placeholder="Reason (optional). It is recorded for the moderators, not shown to anyone."
              onChange={(e) => setReason(e.target.value)} />
            <div className="cm-actions">
              <button type="button" className="btn danger" disabled={busy}
                onClick={handleRemove}>
                {busy ? "Removing..." : "Yes, remove"}
              </button>
              <button type="button" className="btn outline" disabled={busy}
                onClick={() => { setRemoving(false); setReason(""); }}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {replying && (
          <CommentForm placeholder="Write a reply..." submitLabel="Reply" autoFocus
            onSubmit={handleReply} onCancel={() => setReplying(false)} />
        )}

        <ErrorNote error={error} />
      </div>

      {repliesView}
    </div>
  );
}

// The whole comments area of a post page.
function CommentSection({ post, user }) {
  const [data, setData] = useState({ items: [], total: 0, pinnedCommentId: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { hash } = useLocation();

  // Asks the server for the comments. Every change calls this again,
  // so the page always matches the server (total, pin, placeholders).
  async function reload() {
    try {
      setData(await getComments(post.id));
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
  }, [post.id]);

  // A link like #comments or #comment-12: scroll there once the list is loaded.
  useEffect(() => {
    if (!loading && hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView({
        behavior: "smooth",
        block: hash === "#comments" ? "start" : "center",
      });
    }
  }, [loading, hash]);

  async function handleNewComment(body, file) {
    await addComment(post.id, body, undefined, file);
    await reload();
  }

  // The list is flat (oldest first). Group it by parent to make the tree:
  // key 0 holds the top-level comments, other keys hold the replies of that comment.
  const childrenByParent = new Map();
  data.items.forEach((c) => {
    const key = c.parentId ?? 0;
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(c);
  });
  const roots = childrenByParent.get(0) || [];

  // The pinned comment is also shown at the top, with its parent for context.
  const byId = new Map(data.items.map((c) => [c.id, c]));
  const pinned = data.pinnedCommentId ? byId.get(data.pinnedCommentId) : null;
  const pinnedParent = pinned && pinned.parentId ? byId.get(pinned.parentId) : null;

  function jumpTo(id) {
    document.getElementById("comment-" + id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const ctx = { user, post, reload };

  return (
    <section className="cm" id="comments">
      <h2>Comments{data.total > 0 ? " (" + data.total + ")" : ""}</h2>

      {user.schoolVerified ? (
        <CommentForm placeholder="Add a comment..." submitLabel="Comment"
          onSubmit={handleNewComment} />
      ) : (
        <div className="cm-notice">
          Only school-verified accounts can comment.{" "}
          <Link to="/school">Verify your school account</Link>.
        </div>
      )}

      {pinned && !pinned.deleted && !pinned.blocked && (
        <div className="cm-pinned">
          <div className="cm-pinned-label">📌 Pinned by the author</div>
          {pinnedParent && (
            <blockquote className="cm-context">
              {pinnedParent.deleted || pinnedParent.blocked
                ? "In reply to a deleted comment"
                : "In reply to " + (pinnedParent.author?.displayName || "[deleted]") +
                  ": " + snippet(pinnedParent.body || "📷 Picture")}
            </blockquote>
          )}
          <div className="fd-meta">
            <Author author={pinned.author} />
            <span>•</span>
            <span>{timeAgo(pinned.createdAt)}</span>
          </div>
          <p className="cm-body">{pinned.body || "📷 Picture"}</p>
          <button type="button" className="cm-link" onClick={() => jumpTo(pinned.id)}>
            Go to comment
          </button>
        </div>
      )}

      {error && <p className="cm-error">{error}</p>}
      {loading && <p className="cm-empty">Loading...</p>}

      {!loading && !error && roots.length === 0 && (
        <p className="cm-empty">Wala pang comments. Be the first!</p>
      )}

      {roots.map((c) => (
        <CommentItem key={c.id} comment={c} depth={1}
          childrenByParent={childrenByParent} ctx={ctx} />
      ))}
    </section>
  );
}

export default CommentSection;