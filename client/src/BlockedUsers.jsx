import "./BlockedUsers.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getBlocks, setBlocked, fileUrl } from "./auth";

function BlockedUsers() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");
  const [busyUser, setBusyUser] = useState("");  // the username being unblocked
  const [reloadKey, setReloadKey] = useState(0); // change it to ask the server again

  // Loads the list when the page opens, when the page number changes, or after an unblock.
  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setError("");

    getBlocks(page)
      .then((result) => {
        if (cancelled) return;
        // The last person on page 2 was unblocked: go back one page.
        if (result.items.length === 0 && page > 1) {
          setPage(page - 1);
          return;
        }
        setData(result);
      })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [page, reloadKey]);

  async function unblock(person) {
    setBusyUser(person.username);
    setError("");
    setFlash("");
    try {
      await setBlocked(person.username, false);
      setFlash("Unblocked " + (person.displayName || person.username) + ".");
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyUser("");
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <main className="bl">
      <Link to="/settings" className="bl-back">← Settings</Link>
      <h1>Blocked users</h1>
      <p className="bl-intro">
        You don't see their posts and comments, and they can't comment on, reply to, or vote on
        yours. They are not told. Only you can see this list.
      </p>

      {flash && <p className="bl-flash">{flash}</p>}
      {error && <p className="bl-error">{error}</p>}
      {loading && <p className="fd-empty">Loading...</p>}

      {!loading && !error && data.items.length === 0 && (
        <p className="fd-empty">Wala kang naka-block. Good vibes lang!</p>
      )}

      {!loading && data.items.map((person) => {
        const name = person.displayName || person.username;
        const avatar = fileUrl(person.avatarUrl);
        return (
          <div className="bl-row" key={person.id}>
            <span className="bl-avatar">
              {avatar ? <img src={avatar} alt="" /> : name[0].toUpperCase()}
            </span>
            <span className="bl-info">
              <Link to={"/u/" + person.username}><strong>{name}</strong></Link>
              <small>u/{person.username} • blocked {new Date(person.blockedAt).toLocaleDateString()}</small>
            </span>
            <button type="button" className="btn outline" disabled={busyUser === person.username}
              onClick={() => unblock(person)}>
              {busyUser === person.username ? "Working..." : "Unblock"}
            </button>
          </div>
        );
      })}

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

export default BlockedUsers;