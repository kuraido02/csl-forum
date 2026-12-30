import "./BlockButton.css";
import { useState } from "react";
import { setBlocked } from "./auth";

// A friendly sentence for each thing the server can answer.
function explain(err) {
  switch (err.code) {
    case "VALIDATION_ERROR": return "You can't block this account.";
    case "NOT_FOUND": return "This user is no longer available.";
    case "CONFLICT": return "You can block up to 200 people. Unblock someone first.";
    case "RATE_LIMITED": return "Too many block actions. Please try again later.";
    default: return err.message;
  }
}

// Block / Unblock for one person. `blocked` is the current state (the parent owns it),
// and onChange(newState) tells the parent when it changed.
function BlockButton({ username, name, blocked, onChange }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(wantBlocked) {
    setBusy(true);
    setError("");
    try {
      const result = await setBlocked(username, wantBlocked);
      onChange(result.blocked); // the server's answer is the truth
      setConfirming(false);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bk">
      {blocked && (
        <button type="button" className="btn outline" disabled={busy} onClick={() => run(false)}>
          {busy ? "Working..." : "Unblock"}
        </button>
      )}

      {!blocked && !confirming && (
        <button type="button" className="btn outline" onClick={() => setConfirming(true)}>
          Block
        </button>
      )}

      {/* Blocking asks first, because it changes a lot of what you see */}
      {!blocked && confirming && (
        <div className="bk-confirm">
          <p>
            Block {name}? You won't see their posts or comments, and they won't be able to
            comment on, reply to, or vote on yours. They are not told.
          </p>
          <div className="bk-actions">
            <button type="button" className="btn danger" disabled={busy} onClick={() => run(true)}>
              {busy ? "Working..." : "Yes, block"}
            </button>
            <button type="button" className="btn outline" disabled={busy}
              onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="bk-error">{error}</p>}
    </div>
  );
}

export default BlockButton;