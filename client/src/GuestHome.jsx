import "./Home.css";
import "./GuestHome.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getPublicPosts, getOrganizations } from "./auth";
import { Bulb } from "./VoteButtons";

// One read-only card. The whole card is a link to the login page.
function GuestCard({ post }) {
  const name = post.author?.displayName || "[deleted]";
  const course = post.author?.course?.code;
  const when = new Date(post.publishedAt).toLocaleDateString();
  const count = post.commentCount;

  return (
    <Link to="/login" className="gh-post">
      <div className="fd-meta">
        {/* The real avatar is not sent to guests, so we show the first letter */}
        <span className="fd-avatar">{name[0].toUpperCase()}</span>
        <span className="fd-name">{name}</span>
        {course && <span className="gh-course">{course}</span>}
        <span>•</span>
        <span>{when}</span>
        <span className="fd-pill">{post.organization.code}</span>
      </div>

      <h2>{post.title}</h2>

      {post.excerpt && (
        <p className="fd-excerpt">
          {post.excerpt}{post.excerpt.length >= 300 ? "…" : ""}
        </p>
      )}

      <div className="gh-stats">
        <span title="Score"><Bulb /> {post.score}</span>
        <span title={count + (count === 1 ? " comment" : " comments")}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-4 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
          </svg>
          {" "}{count}
        </span>
        <span className="gh-more">Log in to read more →</span>
      </div>
    </Link>
  );
}

// The home page for people who are not logged in.
function GuestHome() {
  const [organizations, setOrganizations] = useState([]);
  const [organization, setOrganization] = useState(""); // "" means all
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // The five tags for the filter pills (no login needed).
  useEffect(() => {
    getOrganizations().then(setOrganizations).catch(() => {});
  }, []);

  // Loads the preview when the page opens, and again when a pill is chosen.
  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getPublicPosts(organization)
      .then((result) => { if (!cancelled) setPosts(result.items); })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err.code === "RATE_LIMITED"
            ? "Maraming bumibisita ngayon. Please try again in a minute."
            : err.message
        );
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [organization]);

  return (
    <main className="feed">
      <div className="fd-welcome">
        <h1>Kumusta! Welcome to TALAVYN</h1>
        <p>
          The forum of our school's students and teachers. Thinking of enrolling,
          or just visiting? See what our students are talking about. Log in with
          your school account to read the full posts, comment, and vote.
        </p>
        <div className="fd-actions">
          <Link to="/login" className="btn">Log In</Link>
          <Link to="/signup" className="btn outline">Sign Up</Link>
        </div>
      </div>

      <h2 className="gh-heading">Recent posts from our students</h2>

      <div className="fd-filters">
        <button className={organization === "" ? "active" : ""}
          onClick={() => setOrganization("")}>
          All
        </button>
        {organizations.map((o) => (
          <button key={o.id} title={o.name}
            className={organization === o.code ? "active" : ""}
            onClick={() => setOrganization(o.code)}>
            {o.code}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="fd-empty">Loading...</p>}

      {!loading && !error && posts.length === 0 && (
        <p className="fd-empty">Wala pang posts dito.</p>
      )}

      {!loading && posts.map((post) => (
        <GuestCard key={post.id} post={post} />
      ))}

      {!loading && posts.length > 0 && (
        <div className="fd-welcome gh-cta">
          <p>Want to read the full posts and join the conversation?</p>
          <div className="fd-actions">
            <Link to="/login" className="btn">Log In</Link>
            <Link to="/signup" className="btn outline">Sign Up</Link>
          </div>
        </div>
      )}
    </main>
  );
}

export default GuestHome;