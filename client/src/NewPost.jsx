import "./NewPost.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getOrganizations, createPost } from "./auth";

const EMPTY_FORM = { title: "", organizationId: "", body: "", linkUrl: "" };
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Shows a red message under an input, only if there is one.
function FieldError({ message }) {
  return message ? <p className="field-error">{message}</p> : null;
}

function NewPost({ user }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [image, setImage] = useState(null);     // the chosen file
  const [preview, setPreview] = useState("");   // a temporary address to show it
  const [organizations, setOrganizations] = useState([]);
  const [error, setError] = useState(null);     // { code, message } for the whole form
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  // Load the tags for the dropdown, once.
  useEffect(() => {
    getOrganizations()
      .then(setOrganizations)
      .catch((err) => setError(err));
  }, []);

  // Make a preview address when a photo is chosen, and clean it up afterwards.
  useEffect(() => {
    if (!image) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(image); // a temporary address that points to the file
    setPreview(url);
    return () => URL.revokeObjectURL(url);  // frees the memory when the photo changes
  }, [image]);

  function update(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function handleFile(e) {
    const file = e.target.files[0];
    e.target.value = ""; // lets the same file be chosen again later
    if (!file) return;

    // The same rules as the contract: jpeg/png/webp, up to 5 MB.
    if (!ALLOWED_TYPES.includes(file.type)) {
      setFieldErrors({ ...fieldErrors, image: "Use a JPG, PNG or WebP photo." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFieldErrors({ ...fieldErrors, image: "Photo must be under 5 MB." });
      return;
    }
    setFieldErrors({ ...fieldErrors, image: "" });
    setImage(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const title = form.title.trim();
    const body = form.body.trim();
    const linkUrl = form.linkUrl.trim();

    const problems = {};
    if (!title) problems.title = "Write a title.";
    if (!form.organizationId) problems.organizationId = "Choose a tag.";
    if (linkUrl && (!/^https?:\/\//i.test(linkUrl) || linkUrl.length > 2048)) {
      problems.linkUrl = "Enter a full link that starts with http:// or https://";
    }
    if (Object.keys(problems).length > 0) {
      setFieldErrors(problems);
      return;
    }
    if (!body && !linkUrl && !image) {
      setError({ code: "VALIDATION_ERROR", message: "Add some text, a link, or a photo." });
      return;
    }

    setSubmitting(true);
    try {
      await createPost({ title, organizationId: form.organizationId, body, linkUrl }, image);
      setSent(true);
    } catch (err) {
      setError(err);                  // the thrown { code, message, fields? }
      setFieldErrors(err.fields || {});
    } finally {
      setSubmitting(false);
    }
  }

  function writeAnother() {
    setForm(EMPTY_FORM);
    setImage(null);
    setError(null);
    setFieldErrors({});
    setSent(false);
  }

  // After a successful send, show this instead of the form.
  if (sent) {
    return (
      <main className="np">
        <div className="np-card np-center">
          <h1>Salamat!</h1>
          <p>
            Your post was sent for review. It will appear on the homepage once a
            moderator approves it.
          </p>
          <div className="np-actions np-actions-center">
            <Link to="/" className="btn">Back to the feed</Link>
            <button type="button" className="btn outline" onClick={writeAnother}>
              Write another post
            </button>
          </div>
        </div>
      </main>
    );
  }

  // A soft notice, not a block: the server decides in the end.
  const notVerified = !user.schoolVerified;
  const noCourse = !user.profile?.course;

  return (
    <main className="np">
      <form className="np-card" onSubmit={handleSubmit}>
        <h1>New Post</h1>

        {(notVerified || noCourse) && (
          <div className="np-notice">
            Only school-verified accounts with a course can post.
            {notVerified && <> <Link to="/school">Verify your school account</Link>.</>}
            {noCourse && <> <Link to="/edit-profile">Choose your course</Link>.</>}
          </div>
        )}

        <input name="title" placeholder="Title" value={form.title}
          maxLength={200} onChange={update} />
        <FieldError message={fieldErrors.title} />

        <label htmlFor="organizationId">Tag</label>
        <select id="organizationId" name="organizationId" value={form.organizationId}
          onChange={update}>
          <option value="">Choose a tag</option>
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>{o.code} — {o.name}</option>
          ))}
        </select>
        <p className="hint">Pick the topic area. A moderator may correct the tag.</p>
        <FieldError message={fieldErrors.organizationId} />

        <textarea name="body" placeholder="Write something... (optional if you add a link or a photo)"
          rows={6} maxLength={10000} value={form.body} onChange={update} />
        <FieldError message={fieldErrors.body} />

        <input name="linkUrl" placeholder="Link, e.g. a YouTube or Google Drive link (optional)"
          value={form.linkUrl} onChange={update} />
        <FieldError message={fieldErrors.linkUrl} />

        <div className="np-photo">
          {/* The label acts as the button; the real file input is hidden */}
          <label className="btn outline">
            {image ? "Change photo" : "Add a photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp"
              onChange={handleFile} hidden />
          </label>
          {image && (
            <button type="button" className="btn outline" onClick={() => setImage(null)}>
              Remove photo
            </button>
          )}
          <span className="hint">JPG, PNG or WebP, up to 5 MB</span>
        </div>
        {preview && <img className="np-preview" src={preview} alt="Preview of your photo" />}
        <FieldError message={fieldErrors.image} />

        {error && (
          <div className="np-error">
            <p>
              {error.code === "RATE_LIMITED"
                ? "You reached the limit of 10 new posts per hour. Please try again later."
                : error.message}
            </p>
            {error.code === "SCHOOL_NOT_VERIFIED" && (
              <p><Link to="/school">Verify your school account</Link>, then try again. Your text is still here.</p>
            )}
            {error.code === "PROFILE_INCOMPLETE" && (
              <p><Link to="/edit-profile">Choose your course</Link>, then try again. Your text is still here.</p>
            )}
          </div>
        )}

        <div className="np-actions">
          <button className="btn" disabled={submitting}>
            {submitting ? "Sending..." : "Send for review"}
          </button>
          <Link to="/" className="btn outline">Cancel</Link>
        </div>
      </form>
    </main>
  );
}

export default NewPost;