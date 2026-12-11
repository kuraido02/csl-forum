import { useState, useEffect } from "react";
import { getPosts } from "./auth";
import { PostCard } from "./PostParts";

// The Newest / Popular tabs.
export function SortTabs({ sort, onChange }) {
  return (
    <div className="fd-sort">
      <button type="button" className={sort === "new" ? "active" : ""}
        onClick={() => onChange("new")}>
        Newest
      </button>
      <button type="button" className={sort === "popular" ? "active" : ""}
        onClick={() => onChange("popular")}>
        Popular
      </button>
      {sort === "popular" && <span className="fd-sort-note">Top posts of the last 7 days</span>}
    </div>
  );
}

// The posts for one organization (or all) in one order. The parent gives it a `key`
// that changes with organization and sort, so the page number starts at 1 each time.
function FeedPosts({ organization, sort, onShowNewest }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getPosts(organization, page, sort)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [organization, sort, page]);

  function goToPage(p) {
    setPage(p);
    window.scrollTo({ top: 0 });
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <>
      {error && <p className="error">{error}</p>}
      {loading && <p className="fd-empty">Loading...</p>}

      {!loading && !error && data.items.length === 0 && (
        sort === "popular" ? (
          <div className="fd-empty">
            <p>Wala pang popular posts this week.</p>
            <button type="button" className="btn outline" onClick={onShowNewest}>
              See the newest posts
            </button>
          </div>
        ) : (
          <p className="fd-empty">Wala pang posts dito.</p>
        )
      )}

      {!loading && data.items.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}

      {!loading && data.total > data.pageSize && (
        <div className="fd-pager">
          <button className="btn outline" disabled={page <= 1}
            onClick={() => goToPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className="btn outline" disabled={page >= pages}
            onClick={() => goToPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}

export default FeedPosts;