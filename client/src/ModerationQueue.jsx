import "./Moderation.css";
import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { getModerationPosts, getCourses, isAdmin, fileUrl } from "./auth";
import { Author, domainOf } from "./PostParts";

const TABS = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

function ModerationQueue({ user }) {
  const admin = isAdmin(user);
  const location = useLocation();

  // A message sent by the review page after a decision, like "Approved: Hello".
  const [flash, setFlash] = useState(location.state?.message || "");

  const [status, setStatus] = useState("pending"); // the selected tab
  const [department, setDepartment] = useState(""); // admins only: "" means all
  const [departments, setDepartments] = useState([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Admins get a department filter. The departments come from the courses list.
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

  // Loads the list when the tab, page or department changes.
  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getModerationPosts(status, page, admin ? department : "")
      .then((result) => { if (!cancelled) setData(result); })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [status, page, department, admin]);

  function changeTab(key) {
    setStatus(key);
    setPage(1);
    setFlash("");
  }

  function changeDepartment(code) {
    setDepartment(code);
    setPage(1);
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  // Who is looking, shown under the title.
  let who = "All departments (admin)";
  if (!admin && user.moderator) {
    const office = user.moderator.office === "president" ? "President" : "Vice President";
    who = user.moderator.department.name + " — " + office;
  }

  return (
    <main className="mod">
      <h1>Moderation</h1>
      <p className="mod-who">{who}</p>

      {flash && <p className="mod-flash">{flash}</p>}

      <div className="mod-tabs">
        {TABS.map((t) => (
          <button key={t.key} className={status === t.key ? "active" : ""}
            onClick={() => changeTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {admin && (
        <select className="mod-filter" value={department}
          onChange={(e) => changeDepartment(e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.code} value={d.code}>{d.code} — {d.name}</option>
          ))}
        </select>
      )}

      {error && <p className="error">{error}</p>}
      {loading && <p className="mod-empty">Loading...</p>}

      {!loading && !error && data.items.length === 0 && (
        <p className="mod-empty">
          {status === "pending" ? "Walang naghihintay na posts. All caught up!" : "Wala pang posts dito."}
        </p>
      )}

      {!loading && data.items.map((p) => (
        <article className="mod-card" key={p.id}>
          <div className="fd-meta">
            <Author author={p.author} />
            <span>•</span>
            <span>{new Date(p.createdAt).toLocaleDateString()}</span>
            <span className="fd-pill">{p.organization.code}</span>
          </div>

          <h2><Link to={"/moderation/" + p.id}>{p.title}</Link></h2>

          <div className="mod-body">
            {p.imageUrl && <img className="mod-thumb" src={fileUrl(p.imageUrl)} alt="" />}
            <div>
              {p.excerpt && <p className="mod-excerpt">{p.excerpt}</p>}
              {p.linkUrl && <small className="mod-link">🔗 {domainOf(p.linkUrl)}</small>}
              {admin && p.department && (
                <small className="mod-dept">Department: {p.department.code}</small>
              )}
            </div>
          </div>

          {/* The decision that was made, with the note */}
          {p.review && (
            <div className={"mod-record " + p.review.decision}>
              <strong>{p.review.decision === "approved" ? "Approved" : "Rejected"}</strong>
              {p.review.moderator && " by u/" + p.review.moderator.username}
              {" on " + new Date(p.review.reviewedAt).toLocaleDateString()}
              {p.review.note && <p>{p.review.note}</p>}
            </div>
          )}

          <Link to={"/moderation/" + p.id} className="btn">
            {p.status === "pending" ? "Review" : "View"}
          </Link>
        </article>
      ))}

      {!loading && data.total > data.pageSize && (
        <div className="mod-pager">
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

export default ModerationQueue;