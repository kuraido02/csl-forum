import "./ReportQueue.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getReports, decideReport, getCourses, isAdmin } from "./auth";
import { Author } from "./PostParts";
import Gallery, { postImages } from "./Gallery";
import { reasonLabel } from "./reportReasons";

const TABS = [
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
];

// A short view of what was reported: the post or the comment.
function ReportedContent({ row }) {
  if (row.targetType === "post" && row.post) {
    const p = row.post;
    return (
      <div className="rq-content">
        <div className="fd-meta">
          <Author author={p.author} />
          <span>•</span>
          <span>{new Date(p.publishedAt || p.createdAt).toLocaleDateString()}</span>
        </div>
        <h2><Link to={"/posts/" + p.id}>{p.title}</Link></h2>
        {p.excerpt && <p className="rq-text">{p.excerpt}</p>}
        <Gallery images={postImages(p)} />
      </div>
    );
  }

  if (row.targetType === "comment" && row.comment) {
    const c = row.comment;
    return (
      <div className="rq-content">
        <div className="fd-meta">
          <Author author={c.author} />
          <span>•</span>
          <span>{new Date(c.createdAt).toLocaleDateString()}</span>
        </div>
        {c.body && <p className="rq-text">{c.body}</p>}
        {Array.isArray(c.images) && c.images.length > 0 && <Gallery images={c.images} />}
        {c.post && (
          <small>
            On <Link to={"/posts/" + c.post.id + "#comment-" + c.id}>{c.post.title}</Link>
          </small>
        )}
      </div>
    );
  }

  return (
    <div className="rq-content">
      <p className="rq-text">This content is no longer available.</p>
    </div>
  );
}

function ReportQueue({ user }) {
  const admin = isAdmin(user);

  const [status, setStatus] = useState("open");
  const [department, setDepartment] = useState(""); // admins only: "" means all
  const [departments, setDepartments] = useState([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");
  const [reloadKey, setReloadKey] = useState(0); // change it to ask the server again

  // Which row is being decided, and how: { id, decision }
  const [acting, setActing] = useState(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [busy, setBusy] = useState(false);

  // Admins get a department filter, built from the courses list.
  useEffect(() => {
    if (!admin) return;
    getCourses()
      .then((courses) => {
        const byCode = new Map();
        courses.forEach((c) => byCode.set(c.department.code, c.department));
        setDepartments([...byCode.values()]);
      })
      .catch(() => {});
  }, [admin]);

  // Loads the list when the tab, page or department changes, or after a decision.
  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getReports(status, page, admin ? department : "")
      .then((result) => {
        if (cancelled) return;
        // The last row of page 2 was decided: go back one page.
        if (result.items.length === 0 && page > 1) {
          setPage(page - 1);
          return;
        }
        setData(result);
      })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [status, page, department, admin, reloadKey]);

  function changeTab(key) {
    setStatus(key);
    setPage(1);
    setActing(null);
    setFlash("");
  }

  function changeDepartment(code) {
    setDepartment(code);
    setPage(1);
    setActing(null);
  }

  function startAction(id, decision) {
    setActing({ id, decision });
    setNote("");
    setNoteError("");
  }

  async function confirm(row) {
    // Removing a POST needs a note: the author sees it as the reason.
    if (acting.decision === "remove" && row.targetType === "post" && !note.trim()) {
      setNoteError("Write a note: the author will see why the post was removed.");
      return;
    }

    setBusy(true);
    setNoteError("");
    setFlash("");
    try {
      const result = await decideReport(row.id, acting.decision, note.trim());
      setFlash(
        (result.decision === "removed" ? "Removed. " : "Dismissed. ") +
        result.closed + (result.closed === 1 ? " report" : " reports") + " closed."
      );
      setActing(null);
      setNote("");
      setReloadKey((k) => k + 1);
    } catch (err) {
      if (err.code === "CONFLICT" || err.code === "NOT_FOUND") {
        // Someone decided first, or the content is gone. Show the fresh list.
        setFlash("Someone already decided this, or the content is gone. The list was refreshed.");
        setActing(null);
        setReloadKey((k) => k + 1);
      } else {
        setNoteError(err.fields?.note || err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <main className="rq">
      <h1>Reports</h1>
      <p className="rq-who">
        {admin ? "All departments (admin)" : user.moderator?.department?.name}
      </p>

      {flash && <p className="rq-flash">{flash}</p>}

      <div className="fd-sort">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={status === t.key ? "active" : ""}
            onClick={() => changeTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {admin && (
        <select className="rq-filter" value={department}
          onChange={(e) => changeDepartment(e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.code} value={d.code}>{d.code} — {d.name}</option>
          ))}
        </select>
      )}

      {error && <p className="rq-error">{error}</p>}
      {loading && <p className="fd-empty">Loading...</p>}

      {!loading && !error && data.items.length === 0 && (
        <p className="fd-empty">
          {status === "open" ? "Walang open reports. All clear!" : "Wala pang closed reports."}
        </p>
      )}

      {!loading && data.items.map((row) => (
        <article className="rq-card" key={row.id}>
          <div className="rq-top">
            <span className="rq-type">{row.targetType === "post" ? "Post" : "Comment"}</span>
            {admin && row.department && <span className="rq-dept">{row.department.code}</span>}
            <span className="rq-count">
              Reported {row.reportCount} {row.reportCount === 1 ? "time" : "times"}
            </span>
            <small>{new Date(row.firstReportedAt).toLocaleDateString()}</small>
          </div>

          <div className="rq-reasons">
            {Object.entries(row.reasons || {}).map(([reason, count]) => (
              <span className="rq-chip" key={reason}>{reasonLabel(reason)} ×{count}</span>
            ))}
          </div>

          {Array.isArray(row.details) && row.details.length > 0 && (
            <ul className="rq-details">
              {row.details.map((d, i) => <li key={i}>“{d}”</li>)}
            </ul>
          )}

          <ReportedContent row={row} />

          {/* Closed: what was decided */}
          {status === "closed" && (
            <div className={"rq-result " + row.decision}>
              <strong>{row.decision === "removed" ? "Removed" : "Dismissed"}</strong>
              {row.decidedBy && " by u/" + row.decidedBy.username}
              {row.decidedAt && " on " + new Date(row.decidedAt).toLocaleDateString()}
              {row.note && <p>{row.note}</p>}
            </div>
          )}

          {/* Open: the two choices */}
          {status === "open" && acting?.id !== row.id && (
            <div className="rq-actions">
              <button type="button" className="btn outline" onClick={() => startAction(row.id, "dismiss")}>
                Dismiss
              </button>
              <button type="button" className="btn danger" onClick={() => startAction(row.id, "remove")}>
                Remove
              </button>
            </div>
          )}

          {acting?.id === row.id && (
            <div className="rq-panel">
              <p>
                {acting.decision === "dismiss"
                  ? "Dismiss these reports? The content stays."
                  : row.targetType === "post"
                    ? "Remove this post? It goes back to the author as rejected, with your note."
                    : "Remove this comment? It becomes “Removed by a moderator”."}
              </p>
              <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
                placeholder={
                  acting.decision === "remove" && row.targetType === "post"
                    ? "Note for the author (required)"
                    : "Note (optional)"
                } />
              {noteError && <p className="rq-error">{noteError}</p>}
              <div className="rq-actions">
                <button type="button" disabled={busy}
                  className={acting.decision === "remove" ? "btn danger" : "btn"}
                  onClick={() => confirm(row)}>
                  {busy ? "Working..." : acting.decision === "remove" ? "Yes, remove" : "Yes, dismiss"}
                </button>
                <button type="button" className="btn outline" disabled={busy}
                  onClick={() => setActing(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </article>
      ))}

      {!loading && data.total > data.pageSize && (
        <div className="fd-pager">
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

export default ReportQueue;