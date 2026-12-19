import "./SavedPage.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getSavedPosts, getSavedComments } from "./auth";
import { PostCard, Author } from "./PostParts";
import Gallery from "./Gallery";
import SaveButton from "./SaveButton";

const TABS = [
  { key: "posts", label: "Posts" },
  { key: "comments", label: "Comments" },
];

function SavedPage() {
  const [tab, setTab] = useState("posts");
  const [pageOf, setPageOf] = useState({ posts: 1, comments: 1 });
  // Each list is { items, total, pageSize }, or null until it is loaded.
  const [lists, setLists] = useState({ posts: null, comments: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const page = pageOf[tab];

  // Loads the open tab, and again when its page changes.
  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    const ask = tab === "posts" ? getSavedPosts(page) : getSavedComments(page);
    ask
      .then((result) => { if (!cancelled) setLists((l) => ({ ...l, [tab]: result })); })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [tab, page]);

  // Once, load the first page of the Comments list too, so both tabs can show a count.
  useEffect(() => {
    getSavedComments(1)
      .then((r) => setLists((l) => (l.comments ? l : { ...l, comments: r })))
      .catch(() => {});
  }, []);

  function goToPage(p) {
    setPageOf((pages) => ({ ...pages, [tab]: p }));
    window.scrollTo({ top: 0 });
  }

  const current = lists[tab];
  const pages = current ? Math.max(1, Math.ceil(current.total / current.pageSize)) : 1;

  return (
    <main className="sv">
      <h1>Saved</h1>
      <p className="sv-intro">Only you can see what you save.</p>

      <div className="fd-sort">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? "active" : ""}
            onClick={() => setTab(t.key)}>
            {t.label}{lists[t.key] ? " (" + lists[t.key].total + ")" : ""}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="fd-empty">Loading...</p>}

      {!loading && !error && current && current.items.length === 0 && (
        <p className="fd-empty">
          {tab === "posts"
            ? "Wala ka pang saved posts. Tap the bookmark under a post to keep it here."
            : "Wala ka pang saved comments. Tap the bookmark next to a comment to keep it here."}
        </p>
      )}

      {!loading && current && tab === "posts" && current.items.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}

      {!loading && current && tab === "comments" && current.items.map((c) => (
        <article className="profile-comment" key={c.id}>
          <div className="fd-meta">
            <Author author={c.author} />
            <span>•</span>
            <span>{new Date(c.createdAt).toLocaleDateString()}</span>
          </div>
          <small>
            {c.parentId ? "Reply" : "Comment"} on{" "}
            <Link to={"/posts/" + c.post.id + "#comment-" + c.id}>{c.post.title}</Link>
          </small>
          {c.body && <p>{c.body}</p>}
          {Array.isArray(c.images) && c.images.length > 0 && (
            <div className="sv-pic"><Gallery images={c.images} /></div>
          )}
          <div className="sv-row">
            <small>Saved {new Date(c.savedAt).toLocaleDateString()}</small>
            <SaveButton kind="comments" id={c.id} small saved={c.saved ?? true} />
          </div>
        </article>
      ))}

      {!loading && current && current.total > current.pageSize && (
        <div className="fd-pager">
          <button className="btn outline" disabled={page <= 1}
            onClick={() => goToPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className="btn outline" disabled={page >= pages}
            onClick={() => goToPage(page + 1)}>Next</button>
        </div>
      )}
    </main>
  );
}

export default SavedPage;