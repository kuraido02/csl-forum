import "./Home.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getPosts, getOrganizations } from "./auth";
import { PostCard } from "./PostParts";
import GuestHome from "./GuestHome";

function Home({ user }) {
  const loggedIn = Boolean(user);

  const [organizations, setOrganizations] = useState([]);
  const [organization, setOrganization] = useState(""); // "" means all
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Load the organization pills once, when a logged-in user opens the page.
  useEffect(() => {
    if (!loggedIn) return;
    getOrganizations().then(setOrganizations).catch(() => {});
  }, [loggedIn]);

  // Load the posts whenever the filter or the page changes.
  useEffect(() => {
    if (!loggedIn) return;

    let cancelled = false; // set to true when this request becomes out of date
    setLoading(true);
    setError("");

    getPosts(organization, page)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    // React runs this when the filter or page changes again. If the user taps
    // two pills quickly, the slow answer of the first tap must not replace the
    // answer of the second one.
    return () => { cancelled = true; };
  }, [loggedIn, organization, page]);

  function changeOrganization(code) {
    setOrganization(code);
    setPage(1); // a new filter starts on page 1
  }

  function goToPage(p) {
    setPage(p);
    window.scrollTo({ top: 0 });
  }

    // Guests get the read-only preview page.
  if (!loggedIn) return <GuestHome />;

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <main className="feed">
      <div className="fd-filters">
        <button className={organization === "" ? "active" : ""}
          onClick={() => changeOrganization("")}>
          All
        </button>
        {organizations.map((o) => (
          <button key={o.id} title={o.name}
            className={organization === o.code ? "active" : ""}
            onClick={() => changeOrganization(o.code)}>
            {o.code}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}

      {loading && <p className="fd-empty">Loading...</p>}

      {!loading && !error && data.items.length === 0 && (
        <p className="fd-empty">Wala pang posts dito.</p>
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
    </main>
  );
}

export default Home;