import "./NewPost.css";
import { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { getPost, getOrganizations, updatePost } from "./auth";
import useImageList from "./useImageList";
import ImagePicker from "./ImagePicker";

const MAX_IMAGES = 5;

// Shows a red message under an input, only if there is one.
function FieldError({ message }) {
  return message ? <p className="field-error">{message}</p> : null;
}

function EditPost({ user }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [post, setPost] = useState(null);
  const [form, setForm] = useState(null); // filled in when the post arrives
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [removedIds, setRemovedIds] = useState([]); // ids of saved pictures to remove
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // The saved pictures that stay, and how many new ones may still be added.
  // (These hooks and values come before the early returns below, as React requires.)
  const existing = post?.images || [];
  const keptCount = existing.filter((i) => !removedIds.includes(i.id)).length;
  const pictures = useImageList(MAX_IMAGES - keptCount);

  // Load the post and the tags together.
  useEffect(() => {
    let cancelled = false;
    Promise.all([getPost(id), getOrganizations()])
      .then(([p, orgs]) => {
        if (cancelled) return;
        setPost(p);
        setOrganizations(orgs);
        setForm({
          title: p.title,
          organizationId: String(p.organization.id),
          body: p.body || "",
          linkUrl: p.linkUrl || "",
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.code === "NOT_FOUND") setNotFound(true);
        else setLoadError(err.message);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  if (loading) return <p className="np-state">Loading...</p>;

  if (notFound) {
    return (
      <main className="np">
        <div className="np-card np-center">
          <h1>Post not found</h1>
          <p>It may have been deleted, or you may not be allowed to see it.</p>
          <Link to="/my-posts" className="btn">Back to My Posts</Link>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="np">
        <div className="np-error"><p>{loadError}</p></div>
      </main>
    );
  }

  // Everyone who can SEE a post can open this address, but only the author may edit.
  if (post.author?.id !== user.id) {
    return (
      <main className="np">
        <div className="np-card np-center">
          <h1>Not your post</h1>
          <p>You can only edit your own posts.</p>
          <Link to={"/posts/" + post.id} className="btn">Back to the post</Link>
        </div>
      </main>
    );
  }

  function update(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const title = form.title.trim();
    const body = form.body.trim();
    const linkUrl = form.linkUrl.trim();
    const newFiles = pictures.items.map((i) => i.file);

    const problems = {};
    if (!title) problems.title = "Write a title.";
    if (linkUrl && (!/^https?:\/\//i.test(linkUrl) || linkUrl.length > 2048)) {
      problems.linkUrl = "Enter a full link that starts with http:// or https://";
    }
    if (Object.keys(problems).length > 0) {
      setFieldErrors(problems);
      return;
    }

    // The post must still have text, a link, or a picture after the edit.
    if (!body && !linkUrl && keptCount + newFiles.length === 0) {
      setError({ code: "VALIDATION_ERROR", message: "A post needs some text, a link, or a picture." });
      return;
    }

    // Send only what changed.
    const changes = {};
    if (title !== post.title) changes.title = title;
    if (Number(form.organizationId) !== post.organization.id) {
      changes.organizationId = form.organizationId;
    }
    if (body !== (post.body || "").trim()) changes.body = body;        // "" clears it
    if (linkUrl !== (post.linkUrl || "")) changes.linkUrl = linkUrl;   // "" clears it
    const picturesChanged = newFiles.length > 0 || removedIds.length > 0;

    if (Object.keys(changes).length === 0 && !picturesChanged) {
      setError({ code: "VALIDATION_ERROR", message: "You haven't changed anything yet." });
      return;
    }

    setSaving(true);
    try {
      await updatePost(id, changes, newFiles, removedIds);
      navigate("/posts/" + id); // the post page now shows "Pending review"
    } catch (err) {
      setError(err);
      setFieldErrors(err.fields || {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="np">
      <form className="np-card" onSubmit={handleSubmit}>
        <h1>Edit Post</h1>

        <div className="np-warning">
          {post.status === "approved"
            ? "This post is on the homepage now. If you save changes, it leaves the homepage until a moderator approves it again."
            : "Saving sends this post to the moderators for review again."}
        </div>

        {post.status === "rejected" && post.review?.note && (
          <div className="np-review">
            <strong>Moderator note:</strong> {post.review.note}
          </div>
        )}

        <input name="title" placeholder="Title" value={form.title}
          maxLength={200} onChange={update} />
        <FieldError message={fieldErrors.title} />

        <label htmlFor="organizationId">Tag</label>
        <select id="organizationId" name="organizationId" value={form.organizationId}
          onChange={update}>
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>{o.code} — {o.name}</option>
          ))}
        </select>
        <FieldError message={fieldErrors.organizationId} />

        <textarea name="body" placeholder="Write something..." rows={6}
          maxLength={10000} value={form.body} onChange={update} />
        <FieldError message={fieldErrors.body} />

        <input name="linkUrl" placeholder="Link (optional)" value={form.linkUrl}
          onChange={update} />
        <FieldError message={fieldErrors.linkUrl} />

        <ImagePicker list={pictures} max={MAX_IMAGES}
          existing={existing} removedIds={removedIds}
          onRemoveExisting={(imageId) => setRemovedIds([...removedIds, imageId])}
          onRestoreExisting={(imageId) => setRemovedIds(removedIds.filter((x) => x !== imageId))}
          serverError={fieldErrors.images || fieldErrors.removeImageIds} />

        {error && (
          <div className="np-error">
            <p>
              {error.code === "RATE_LIMITED"
                ? "Too many attempts. Please try again later."
                : error.message}
            </p>
            {error.code === "SCHOOL_NOT_VERIFIED" && (
              <p><Link to="/school">Verify your school account</Link>, then try again.</p>
            )}
            {error.code === "PROFILE_INCOMPLETE" && (
              <p><Link to="/edit-profile">Choose your course</Link>, then try again.</p>
            )}
          </div>
        )}

        <div className="np-actions">
          <button className="btn" disabled={saving}>
            {saving ? "Saving..." : "Save and send for review"}
          </button>
          <Link to={"/posts/" + post.id} className="btn outline">Cancel</Link>
        </div>
      </form>
    </main>
  );
}

export default EditPost;