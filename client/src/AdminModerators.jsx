import "./AdminModerators.css";
import { useState, useEffect } from "react";
import { getDepartments, assignModerator, removeModerator } from "./auth";

// One office (President or Vice President) of one department.
function OfficeRow({ department, office, label, holder, onChanged }) {
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function handleAssign(e) {
    e.preventDefault();
    setError("");

    const name = username.trim();
    if (!name) {
      setError("Type the username of the person.");
      return;
    }

    setBusy(true);
    try {
      await assignModerator(department.id, office, name);
      setUsername("");
      await onChanged(); // asks the page for a fresh list
    } catch (err) {
      // fields.username has the reason, e.g. "not school-verified"
      setError(err.fields?.username || err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setError("");
    setBusy(true);
    try {
      await removeModerator(department.id, office);
      setConfirmRemove(false);
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="am-row">
      <div className="am-office">{label}</div>

      <div className="am-holder">
        {holder ? (
          <>
            <strong>{holder.displayName || holder.username}</strong>{" "}
            <span className="am-username">u/{holder.username}</span>
          </>
        ) : (
          <span className="am-vacant">Vacant</span>
        )}
      </div>

      <form className="am-form" onSubmit={handleAssign}>
        <input placeholder={holder ? "Replace with username" : "Username to assign"}
          value={username} onChange={(e) => setUsername(e.target.value)} />
        <button className="btn" disabled={busy}>
          {holder ? "Replace" : "Assign"}
        </button>
      </form>

      {error && <p className="field-error">{error}</p>}

      {holder && !confirmRemove && (
        <button type="button" className="btn outline am-remove"
          onClick={() => setConfirmRemove(true)} disabled={busy}>
          Remove
        </button>
      )}

      {holder && confirmRemove && (
        <div className="am-confirm">
          <span>Remove u/{holder.username} from this office? They lose their moderator powers right away.</span>
          <div className="am-actions">
            <button type="button" className="btn danger" disabled={busy} onClick={handleRemove}>
              {busy ? "Removing..." : "Yes, remove"}
            </button>
            <button type="button" className="btn outline" disabled={busy}
              onClick={() => setConfirmRemove(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminModerators() {
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Asks the server for the departments. The rows call this after every change.
  async function load() {
    try {
      setDepartments(await getDepartments());
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Runs once when the page opens.
  useEffect(() => {
    load();
  }, []);

  return (
    <main className="am">
      <h1>Department Moderators</h1>
      <p className="am-intro">
        The President and Vice President of each department review the posts of
        students registered in that department. The person must be active,
        email-verified, school-verified, and registered in a course of the
        department, and can hold only one office.
      </p>

      {error && <p className="error">{error}</p>}
      {loading && <p className="am-empty">Loading...</p>}

      {!loading && departments.map((d) => (
        <section className="am-card" key={d.id}>
          <h2>{d.code} <span>{d.name}</span></h2>
          <OfficeRow department={d} office="president" label="President"
            holder={d.president} onChanged={load} />
          <OfficeRow department={d} office="vice_president" label="Vice President"
            holder={d.vicePresident} onChanged={load} />
        </section>
      ))}
    </main>
  );
}

export default AdminModerators;