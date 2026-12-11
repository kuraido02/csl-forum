import "./SearchBar.css";
import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useUser } from "./UserContext";

// The search field in the navbar. It does not search by itself:
// it sends you to the results page, /search?q=...
function SearchBar() {
  const user = useUser(); // the logged-in user, or null
  const navigate = useNavigate();
  const location = useLocation();
  const [value, setValue] = useState("");

  // On the results page, show the current search in the box.
  useEffect(() => {
    if (location.pathname === "/search") {
      setValue(new URLSearchParams(location.search).get("q") || "");
    }
  }, [location.pathname, location.search]);

  // Search needs a login, so a visitor gets a link to the login page instead.
  if (!user) {
    return <Link to="/login" className="search-guest">Log in to search</Link>;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const q = value.trim();
    if (q.length < 2) return; // the contract: 2 to 100 characters
    navigate("/search?q=" + encodeURIComponent(q));
  }

  return (
    <form className="search" role="search" onSubmit={handleSubmit}>
      <input type="search" placeholder="Search posts, people and tags" aria-label="Search"
        value={value} minLength={2} maxLength={100}
        onChange={(e) => setValue(e.target.value)} />
      <button type="submit" className="search-btn" aria-label="Search">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      </button>
    </form>
  );
}

export default SearchBar;