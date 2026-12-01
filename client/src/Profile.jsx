import "./Profile.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getUserPosts } from "./auth";
import { PostCard } from "./PostParts";

// user = the person shown. isMe = it is the logged-in person's own profile.
// loggedIn = the viewer is logged in (the Posts tab needs a login).
function Profile({ user, isMe = true, loggedIn = true }) {
  const [tab, setTab] = useState("posts");

  // The Posts tab: the list, the page, and the loading state.
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // The contract puts display name, bio, avatar and course inside user.profile.
  const profile = user.profile || {};
  const name = profile.displayName || user.username;
  const joined = new Date(user.createdAt).toLocaleDateString();
  const roleLabel = { admin: "Admin", teacher: "Teacher", student: "Student" }[user.role] || "Student";

  // Loads the posts when the Posts tab is open, and again when the page changes.
  useEffect(() => {
    if (tab !== "posts" || !loggedIn) return; // nothing to load

    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getUserPosts(user.username, page)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [tab, user.username, page, loggedIn]);

  function goToPage(p) {
    setPage(p);
    window.scrollTo({ top: 0 });
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <main className="profile-page">
      <div className="profile-card">
        <div className="profile-top">
          <div className="avatar big">
            {profile.avatarUrl ? (
              <img src={"http://localhost:3000" + profile.avatarUrl} alt="" />
            ) : (
              name[0].toUpperCase()
            )}
          </div>

          <div className="profile-info">
            <h1>{name}</h1>
            <small>u/{user.username}</small>
            <p>
              <span className="badge">{roleLabel}</span>
              <span className={user.schoolVerified ? "badge ok" : "badge warn"}>
                {user.schoolVerified ? "Verified" : "Not verified"}
              </span>
            </p>
          </div>

          {isMe && <Link to="/edit-profile" className="btn outline">Edit profile</Link>}
        </div>

        <p>{profile.bio || "No bio yet."}</p>
        <small>
          {profile.course && profile.course.name + " • "}
          {profile.yearLevel && "Year " + profile.yearLevel + " • "}
          Joined {joined}
        </small>
      </div>

      <div className="profile-card">
        <div className="tabs">
          <button className={tab === "posts" ? "active" : ""} onClick={() => setTab("posts")}>
            Posts{loggedIn && data.total > 0 ? " (" + data.total + ")" : ""}
          </button>
          {isMe && (
            <button className={tab === "comments" ? "active" : ""} onClick={() => setTab("comments")}>
              Comments
            </button>
          )}
        </div>

        {tab === "posts" && !loggedIn && (
          <p className="empty">
            <Link to="/login">Log in</Link> to see {name}'s posts.
          </p>
        )}

        {tab === "posts" && loggedIn && (
          <div className="profile-posts">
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
          </div>
        )}

        {tab === "comments" && isMe && <p className="empty">No comments yet.</p>}
      </div>
    </main>
  );
}

export default Profile;