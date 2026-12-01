import "./Profile.css";
import { useState, useEffect } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { getUser } from "./auth";
import Profile from "./Profile";

// The page at /u/:username. `me` is the logged-in user, or null.
function UserProfile({ me }) {
  const { username } = useParams(); // the :username from the address

  const [person, setPerson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");

  // Loads the profile when the page opens, and again when the username changes.
  useEffect(() => {
    let cancelled = false; // stops an old answer from replacing a newer one
    setLoading(true);
    setNotFound(false);
    setError("");
    setPerson(null);

    getUser(username)
      .then((u) => { if (!cancelled) setPerson(u); })
      .catch((err) => {
        if (cancelled) return;
        if (err.code === "NOT_FOUND") setNotFound(true);
        else setError(err.message);
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [username]);

  // Your own address: show your full profile page instead.
  // (Usernames are not case-sensitive.)
  if (me && me.username.toLowerCase() === username.toLowerCase()) {
    return <Navigate to="/profile" replace />;
  }

  if (loading) return <p className="empty">Loading...</p>;

  if (notFound || error) {
    return (
      <main className="profile-page">
        <div className="profile-card" style={{ textAlign: "center" }}>
          <h1>{notFound ? "User not found" : "Something went wrong"}</h1>
          <p>{notFound ? "Hindi namin mahanap ang user na ito." : error}</p>
          <p><Link to="/">Back to the feed</Link></p>
        </div>
      </main>
    );
  }

  // key={person.username} makes the page start fresh when you go from one profile to another.
  return <Profile key={person.username} user={person} isMe={false} loggedIn={Boolean(me)} />;
}

export default UserProfile;