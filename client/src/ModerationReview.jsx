import "./Moderation.css";
import { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { getModerationPost, getOrganizations, reviewPost, fileUrl } from "./auth";
import { Author, domainOf } from "./PostParts";

function ModerationReview() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [post, setPost] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [organizationId, setOrganizationId] = useState(""); // the tag in the dropdown
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0); // change it to load the post again
  const [deciding, setDeciding] = useState("");  // "approved" or "rejected" while sending
  const [error, setError] = useState("");

  // Load the post and the tags together.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setLoadError("");

    Promise.all([getModerationPost(id), getOrganizations()])
      .then(([p, orgs]) => {
        if (cancelled) return;
        setPost(p);
        setOrganizations(orgs);
        setOrganizationId(String(p.organization.id));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.code === "NOT_FOUND") setNotFound(true);
        else setLoadError(err.message);
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [id, reloadKey]);

  async function decide(decision) {
    setError("");
    setDeciding(decision);

    const options = { note: note.trim() };
    // Send the tag only when the moderator changed it.
    if (Number(organizationId) !== post.organization.id) {
      options.organizationId = Number(organizationId);
    }

    try {
      await reviewPost(id, decision, options);
      navigate("/moderation", {
        state: { message: (decision === "approved" ? "Approved: " : "Rejected: ") + post.title },
      });
    } catch (err) {
      setError(err.fields?.note || err.fields?.organizationId || err.message);
      setDeciding("");
      // "Already reviewed": load the post again so the page matches the server.
      if (err.code === "CONFLICT") setReloadKey((k) => k + 1);
    }
  }

  if (loading) return <p className="mod-empty">Loading...</p>;

  if (notFound) {
    return (
      <main className="mod">
        <div className="mod-card mod-center">
          <h1>Post not found</h1>
          <p>It may be deleted, or it belongs to another department.</p>
          <Link to="/moderation" className="btn">Back to the queue</Link>
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="mod">
        <p className="error">{loadError}</p>
        <Link to="/moderation">← Back to the queue</Link>
      </main>
    );
  }

  const image = fileUrl(post.imageUrl);
  const review = post.review;
  const pending = post.status === "pending";

  return (
    <main className="mod">
      <Link to="/moderation" className="mod-back">← Back to the queue</Link>

      <article className="mod-card">
        <div className="fd-meta">
          <Author author={post.author} />
          <span>•</span>
          <span>Submitted {new Date(post.createdAt).toLocaleDateString()}</span>
          <span className="fd-pill" title={post.organization.name}>{post.organization.code}</span>
        </div>

        <h1>{post.title}</h1>

        {post.body && <p className="mod-full">{post.body}</p>}

        {image && (
          <a href={image} target="_blank" rel="noopener noreferrer">
            <img className="fd-image mod-image" src={image} alt="" />
          </a>
        )}

        {post.linkUrl && (
          <a className="fd-link" href={post.linkUrl} target="_blank" rel="noopener noreferrer">
            🔗 {domainOf(post.linkUrl)}
          </a>
        )}

        {post.department && (
          <small className="mod-dept">
            Moderating department: {post.department.code} — {post.department.name}
          </small>
        )}
      </article>

      {/* Already decided: show the record and no buttons */}
      {!pending && (
        <div className={"mod-card mod-record " + (review?.decision || "")}>
          <strong>This post was already {post.status}.</strong> Only pending posts can be reviewed.
          {review && (
            <p>
              {review.decision === "approved" ? "Approved" : "Rejected"}
              {review.moderator && " by u/" + review.moderator.username}
              {" on " + new Date(review.reviewedAt).toLocaleString()}
            </p>
          )}
          {review?.note && <p>Note: {review.note}</p>}
        </div>
      )}

      {/* Pending: the decision form */}
      {pending && (
        <div className="mod-card mod-form">
          <h2>Your decision</h2>

          <label htmlFor="organizationId">Tag</label>
          <select id="organizationId" value={organizationId}
            onChange={(e) => setOrganizationId(e.target.value)}>
            {organizations.map((o) => (
              <option key={o.id} value={o.id}>{o.code} — {o.name}</option>
            ))}
          </select>
          <p className="hint">Correct the tag if the post is in the wrong one. This never changes which department reviews it.</p>

          <label htmlFor="note">Note for the author (optional)</label>
          <textarea id="note" rows={4} maxLength={500} value={note}
            placeholder="Recommended when rejecting: the author sees this note."
            onChange={(e) => setNote(e.target.value)} />
          <p className="hint">{note.length}/500 • Every decision is recorded with your name and the time.</p>

          {error && <p className="error">{error}</p>}

          <div className="mod-actions">
            <button type="button" className="btn" disabled={Boolean(deciding)}
              onClick={() => decide("approved")}>
              {deciding === "approved" ? "Approving..." : "Approve"}
            </button>
            <button type="button" className="btn danger" disabled={Boolean(deciding)}
              onClick={() => decide("rejected")}>
              {deciding === "rejected" ? "Rejecting..." : "Reject"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export default ModerationReview;