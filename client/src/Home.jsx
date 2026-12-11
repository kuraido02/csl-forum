import "./Home.css";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getOrganizations } from "./auth";
import GuestHome from "./GuestHome";
import FeedPosts, { SortTabs } from "./FeedPosts";

function Home({ user }) {
  const loggedIn = Boolean(user);

  const [organizations, setOrganizations] = useState([]);
  const [organization, setOrganization] = useState(""); // "" means all
  const [sort, setSort] = useState("new");

  // Load the organization chips once, when a logged-in user opens the page.
  useEffect(() => {
    if (!loggedIn) return;
    getOrganizations().then(setOrganizations).catch(() => {});
  }, [loggedIn]);

  // Guests get the read-only preview page.
  if (!loggedIn) return <GuestHome />;

  return (
    <main className="feed">
      <Link to="/posts/new" className="fd-compose">
        Ano'ng gusto mong i-share? Write a post...
      </Link>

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

      <SortTabs sort={sort} onChange={setSort} />

      {/* The key makes the list start again on page 1 when the filter or order changes */}
      <FeedPosts key={organization + "|" + sort} organization={organization}
        sort={sort} onShowNewest={() => setSort("new")} />
    </main>
  );
}

export default Home;