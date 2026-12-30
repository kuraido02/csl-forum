import "./Profile.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getUserPosts, getUserComments, canModerate } from "./auth";
import { PostCard } from "./PostParts";
import { useUser } from "./UserContext";
import BlockButton from "./BlockButton";

// user = the person shown. isMe = it is the logged-in person's own profile.
// loggedIn = the viewer is logged in (the Posts tab needs a login).
function Profile({ user, isMe = true, loggedIn = true }) {
  const viewer = useUser(); // the logged-in person looking at this page
  const [tab, setTab] = useState("posts");

  // Did the viewer block this person? The server tells us in user.blockedByMe.
  const [blocked, setBlocked] = useState(Boolean(user.blockedByMe));

  // The Posts tab: the list, the page, and the loading state.
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // The Comments tab has its own list, page and states.
  const [cPage, setCPage] = useState(1);
  const [cData, setCData] = useState({ items: [], total: 0, pageSize: 20 });
  const [cLoading, setCLoading] = useState(true);
  const [cError, setCError] = useState("");
  const [cForbidden, setCForbidden] = useState(false);

  // Comments are private: the owner, and moderators and admins (the server decides).
  const canSeeComments = isMe || Boolean(viewer && canModerate(viewer));

  // Blocking is for other people's profiles, never for admin accounts.
  const canBlock = loggedIn && !isMe && user.role !== "admin";

  // The contract puts display name, bio, avatar and course inside user.profile.
  const profile = user.profile || {};
  const name = profile.displayName || user.username;
  const joined = new Date(user.createdAt).toLocaleDateString();
  const roleLabel = { admin: "Admin", teacher: "Teacher", student: "Student" }[user.role] || "Student";

  // Loads the posts when the Posts tab is open, and again when the page changes
  // or when the person is unblocked. A blocked person's list is empty, so it is skipped.
  useEffect(() => {
    if (tab !== "posts" || !loggedIn || blocked) return;

    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getUserPosts(user.username, page)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [tab, user.username, page, loggedIn, blocked]);

  // Loads the comments when the Comments tab is open.
  useEffect(() => {
    if (tab !== "comments" || !canSeeComments) return;

    let cancelled = false;
    setCLoading(true);
    setCError("");
    setCForbidden(false);

    getUserComments(user.username, cPage)
      .then((result) => { if (!cancelled) setCData(result); })
      .catch((err) => {
        if (cancelled) return;
        // A moderator of another department gets 403: that is not an error to show in red.
        if (err.code === "FORBIDDEN") setCForbidden(true);
        else setCError(err.message);
      })
      .finally(() => { if (!cancelled) setCLoading(false); });

    return () => { cancelled = true; };
  }, [tab, user.username, cPage, canSeeComments]);

  function handleBlockChange(value) {
    setBlocked(value);
    setPage(1); // after unblocking, the posts start again from page 1
  }

  function goToPage(p) {
    setPage(p);
    window.scrollTo({ top: 0 });
  }

  function goToCommentPage(p) {
    setCPage(p);
    window.scrollTo({ top: 0 });
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const cPages = Math.max(1, Math.ceil(cData.total / cData.pageSize));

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
          {canBlock && (
            <BlockButton username={user.username} name={name}
              blocked={blocked} onChange={handleBlockChange} />
          )}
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
            Posts{loggedIn && !blocked && data.total > 0 ? " (" + data.total + ")" : ""}
          </button>
          {canSeeComments && (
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

        {/* You blocked this person: say so, and offer to undo it */}
        {tab === "posts" && loggedIn && blocked && (
          <div className="bk-note">
            <p>You blocked {name}. Their posts and comments are hidden from you.</p>
            <BlockButton username={user.username} name={name}
              blocked={blocked} onChange={handleBlockChange} />
          </div>
        )}

        {tab === "posts" && loggedIn && !blocked && (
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

        {tab === "comments" && canSeeComments && (
          <div className="profile-posts">
            {cForbidden && (
              <p className="empty">You can only see the comments of students in your own department.</p>
            )}
            {cError && <p className="error">{cError}</p>}
            {cLoading && <p className="fd-empty">Loading...</p>}

            {!cLoading && !cForbidden && !cError && cData.items.length === 0 && (
              <p className="fd-empty">Wala pang comments dito.</p>
            )}

            {!cLoading && !cForbidden && cData.items.map((c) => (
              <article className="profile-comment" key={c.id}>
                <small>
                  {c.parentId ? "Reply" : "Comment"} on{" "}
                  <Link to={"/posts/" + c.post.id + "#comment-" + c.id}>{c.post.title}</Link>
                </small>
                <p>{c.body || "📷 Picture"}</p>
                <small>{new Date(c.createdAt).toLocaleDateString()} • 💡 {c.score}</small>
              </article>
            ))}

            {!cLoading && !cForbidden && cData.total > cData.pageSize && (
              <div className="fd-pager">
                <button className="btn outline" disabled={cPage <= 1}
                  onClick={() => goToCommentPage(cPage - 1)}>Previous</button>
                <span>Page {cPage} of {cPages}</span>
                <button className="btn outline" disabled={cPage >= cPages}
                  onClick={() => goToCommentPage(cPage + 1)}>Next</button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

export default Profile;