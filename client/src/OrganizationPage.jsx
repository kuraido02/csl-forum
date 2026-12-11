import "./Home.css";
import { useState, useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { getOrganization } from "./auth";
import FeedPosts, { SortTabs } from "./FeedPosts";

// The page at /organizations/:code: a header and that tag's posts.
function OrganizationPage() {
  const { code } = useParams();

  const [organization, setOrganization] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [sort, setSort] = useState("new");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setError("");
    setSort("new");

    getOrganization(code)
      .then((o) => { if (!cancelled) setOrganization(o); })
      .catch((err) => {
        if (cancelled) return;
        if (err.code === "NOT_FOUND") setNotFound(true);
        else setError(err.message);
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [code]);

  if (loading) return <p className="fd-empty">Loading...</p>;

  if (notFound || error) {
    return (
      <main className="feed">
        <div className="og-head" style={{ textAlign: "center" }}>
          <h1>{notFound ? "Tag not found" : "Something went wrong"}</h1>
          <p>{notFound ? "Hindi namin mahanap ang tag na ito." : error}</p>
          <p><Link to="/">Back to the feed</Link></p>
        </div>
      </main>
    );
  }

  return (
    <main className="feed">
      <div className="og-head">
        <span className="fd-pill">{organization.code}</span>
        <h1>{organization.name}</h1>
        <p>{organization.postCount} {organization.postCount === 1 ? "post" : "posts"}</p>
      </div>

      <SortTabs sort={sort} onChange={setSort} />

      <FeedPosts key={organization.code + "|" + sort} organization={organization.code}
        sort={sort} onShowNewest={() => setSort("new")} />
    </main>
  );
}

export default OrganizationPage;