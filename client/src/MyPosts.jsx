import "./MyPosts.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getMyPosts, deletePost, fileUrl } from "./auth";
import { domainOf } from "./PostParts";

const TABS = [
  { key: "", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

const STATUS_TEXT = {
  pending: "Pending review",
  approved: "On the feed",
  rejected: "Rejected",
};

function MyPosts() {
  const [status, setStatus] = useState(""); // the selected tab ("" = all)
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0); // change it to ask for a fresh list
  const [confirmId, setConfirmId] = useState(null); // post waiting for "Yes, delete"
  const [busyId, setBusyId] = useState(null);

  // Loads the list when the tab or page changes, or when reloadKey changes.
  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getMyPosts(status, page)
      .then((result) => {
        if (cancelled) return;
        // The last post of page 2 was deleted: go back to page 1.
        if (result.items.length === 0 && page > 1) {
          setPage(page - 1);
          return;
        }
        setData(result);
      })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [status, page, reloadKey]);

  function changeTab(key) {
    setStatus(key);
    setPage(1);
    setConfirmId(null);
  }

  async function handleDelete(id) {
    setError("");
    setBusyId(id);
    try {
      await deletePost(id);
      setConfirmId(null);
      setReloadKey((k) => k + 1); // ask for a fresh list
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <main className="mp">
      <div className="mp-top">
        <h1>My Posts</h1>
        <Link to="/posts/new" className="btn">+ New post</Link>
      </div>

      <div className="mp-tabs">
        {TABS.map((t) => (
          <button key={t.key} className={status === t.key ? "active" : ""}
            onClick={() => changeTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="mp-empty">Loading...</p>}

      {!loading && !error && data.items.length === 0 && (
        <p className="mp-empty">
          Wala ka pang posts dito. <Link to="/posts/new">Write one!</Link>
        </p>
      )}

      {!loading && data.items.map((p) => (
        <article className="mp-card" key={p.id}>
          <div className="mp-meta">
            <span className={"mp-status " + p.status}>{STATUS_TEXT[p.status]}</span>
            <span className="fd-pill">{p.organization.code}</span>
            <small>Submitted {new Date(p.createdAt).toLocaleDateString()}</small>
          </div>

          <h2><Link to={"/posts/" + p.id}>{p.title}</Link></h2>

          <div className="mp-body">
            {p.imageUrl && <img className="mp-thumb" src={fileUrl(p.imageUrl)} alt="" />}
            <div>
              {p.excerpt && <p className="mp-excerpt">{p.excerpt}</p>}
              {p.linkUrl && <small className="mp-link">🔗 {domainOf(p.linkUrl)}</small>}
            </div>
          </div>

          {/* The moderator's latest decision, with the note */}
          {p.review?.note && (
            <div className={"mp-note " + p.review.decision}>
              <strong>Moderator note:</strong> {p.review.note}
            </div>
          )}

          {confirmId !== p.id ? (
            <div className="mp-actions">
              <Link to={"/posts/" + p.id + "/edit"} className="btn">
                {p.status === "rejected" ? "Edit and resubmit" : "Edit"}
              </Link>
              <button type="button" className="btn outline" onClick={() => setConfirmId(p.id)}>
                Delete
              </button>
            </div>
          ) : (
            <div className="mp-confirm">
              <p>Delete this post? This cannot be undone.</p>
              <div className="mp-actions">
                <button type="button" className="btn danger" disabled={busyId === p.id}
                  onClick={() => handleDelete(p.id)}>
                  {busyId === p.id ? "Deleting..." : "Yes, delete"}
                </button>
                <button type="button" className="btn outline" disabled={busyId === p.id}
                  onClick={() => setConfirmId(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </article>
      ))}

      {!loading && data.total > data.pageSize && (
        <div className="mp-pager">
          <button className="btn outline" disabled={page <= 1}
            onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className="btn outline" disabled={page >= pages}
            onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

export default MyPosts;