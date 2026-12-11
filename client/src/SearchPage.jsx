import "./SearchPage.css";
import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { searchPosts, searchUsers, searchOrganizations, fileUrl } from "./auth";
import { PostCard } from "./PostParts";

const TABS = [
  { key: "posts", label: "Posts" },
  { key: "people", label: "People" },
  { key: "tags", label: "Tags" },
];

// One person in the People tab: the whole row opens their profile.
function PersonRow({ person }) {
  const name = person.displayName || person.username;
  const avatar = fileUrl(person.avatarUrl);
  const roleLabel = { admin: "Admin", teacher: "Teacher", student: "Student" }[person.role] || "Student";

  return (
    <Link to={"/u/" + person.username} className="sr-row">
      <span className="sr-avatar">
        {avatar ? <img src={avatar} alt="" /> : name[0].toUpperCase()}
      </span>
      <span className="sr-info">
        <strong>{name}</strong>
        <small>u/{person.username}</small>
      </span>
      <span className="sr-badges">
        <span className="sr-badge">{roleLabel}</span>
        {person.course && <span className="sr-badge">{person.course.code}</span>}
      </span>
    </Link>
  );
}

// One tag in the Tags tab: the whole row opens the organization page.
function TagRow({ organization }) {
  return (
    <Link to={"/organizations/" + organization.code} className="sr-row">
      <span className="sr-code">{organization.code}</span>
      <span className="sr-info">
        <strong>{organization.name}</strong>
        <small>{organization.postCount} {organization.postCount === 1 ? "post" : "posts"}</small>
      </span>
    </Link>
  );
}

function SearchPage() {
  // The whole search lives in the address: /search?q=binary&type=people&sort=new
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") || "").trim();
  const typeParam = params.get("type");
  const tab = TABS.some((t) => t.key === typeParam) ? typeParam : "posts";
  const sort = params.get("sort") === "new" ? "new" : "relevance";
  const valid = q.length >= 2 && q.length <= 100;

  // The page number belongs to one search (words + tab + order). When any of them
  // changes, the saved key no longer matches, so we are back on page 1 automatically.
  const key = q + "|" + tab + "|" + sort;
  const [pageState, setPageState] = useState({ key, page: 1 });
  const page = pageState.key === key ? pageState.page : 1;

  const [data, setData] = useState(null); // the answer for the tab that is open
  const [totals, setTotals] = useState({ posts: null, people: null, tags: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function goToPage(p) {
    setPageState({ key, page: p });
    window.scrollTo({ top: 0 });
  }

  function chooseTab(t) {
    setParams({ q, type: t });
  }

  function chooseSort(s) {
    setParams(s === "new" ? { q, type: "posts", sort: "new" } : { q, type: "posts" });
  }

  // When the words change: ask the OTHER two tabs for their totals,
  // so every tab can show its count. (The open tab loads in the next effect.)
  useEffect(() => {
    setTotals({ posts: null, people: null, tags: null });
    if (!valid) return;

    let cancelled = false;
    const setTotal = (name, value) => {
      if (!cancelled) setTotals((t) => ({ ...t, [name]: value }));
    };

    if (tab !== "posts") {
      searchPosts(q, "relevance", 1).then((r) => setTotal("posts", r.total)).catch(() => {});
    }
    if (tab !== "people") {
      searchUsers(q, 1).then((r) => setTotal("people", r.total)).catch(() => {});
    }
    if (tab !== "tags") {
      searchOrganizations(q).then((r) => setTotal("tags", r.items.length)).catch(() => {});
    }
    return () => { cancelled = true; };
    // Only the words matter here, not the tab (the open tab loads itself below).
  }, [q, valid]);

  // Loads the open tab, and again when the tab, the order or the page changes.
  useEffect(() => {
    if (!valid) return;

    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    const ask =
      tab === "posts" ? searchPosts(q, sort, page)
      : tab === "people" ? searchUsers(q, page)
      : searchOrganizations(q);

    ask
      .then((result) => {
        if (cancelled) return;
        setData({ ...result, tab });
        setTotals((t) => ({ ...t, [tab]: tab === "tags" ? result.items.length : result.total }));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err.code === "RATE_LIMITED"
            ? "Too many searches. Please wait a minute and try again."
            : err.fields?.q || err.message
        );
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [q, tab, sort, page, valid]);

  const pages = data && data.pageSize ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <main className="sr">
      <h1>{q ? <>Results for “{q}”</> : "Search"}</h1>

      {!valid && (
        <p className="fd-empty">
          {q.length === 0
            ? "Type what you are looking for in the search bar."
            : q.length < 2
              ? "Type at least 2 characters."
              : "That search is too long (up to 100 characters)."}
        </p>
      )}

      {valid && (
        <>
          <div className="fd-sort">
            {TABS.map((t) => (
              <button key={t.key} type="button" className={tab === t.key ? "active" : ""}
                onClick={() => chooseTab(t.key)}>
                {t.label}{totals[t.key] !== null ? " (" + totals[t.key] + ")" : ""}
              </button>
            ))}
          </div>

          {tab === "posts" && (
            <div className="fd-filters">
              <button type="button" className={sort === "relevance" ? "active" : ""}
                onClick={() => chooseSort("relevance")}>
                Best match
              </button>
              <button type="button" className={sort === "new" ? "active" : ""}
                onClick={() => chooseSort("new")}>
                Newest
              </button>
            </div>
          )}

          {error && <p className="error">{error}</p>}
          {loading && <p className="fd-empty">Searching...</p>}

          {!loading && !error && data && data.tab === tab && (
            <>
              {data.items.length === 0 && (
                <p className="fd-empty">Walang nahanap para sa “{q}”.</p>
              )}

              {tab === "posts" && data.items.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
              {tab === "people" && data.items.map((person) => (
                <PersonRow key={person.id} person={person} />
              ))}
              {tab === "tags" && data.items.map((o) => (
                <TagRow key={o.id} organization={o} />
              ))}

              {tab !== "tags" && data.total > data.pageSize && (
                <div className="fd-pager">
                  <button className="btn outline" disabled={page <= 1}
                    onClick={() => goToPage(page - 1)}>Previous</button>
                  <span>Page {page} of {pages}</span>
                  <button className="btn outline" disabled={page >= pages}
                    onClick={() => goToPage(page + 1)}>Next</button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}

export default SearchPage;