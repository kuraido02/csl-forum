import "./SaveButton.css";
import { useState, useEffect } from "react";
import { setSaved } from "./auth";

// A bookmark. kind = "posts" or "comments". blockedReason = a message when this person
// may not save (not logged in, or not school-verified). Removing a save is always allowed.
function SaveButton({ kind, id, saved, blockedReason = "", small = false }) {
  const [isSaved, setIsSaved] = useState(Boolean(saved));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // If the parent brings a fresh value (for example after a reload), use it.
  useEffect(() => {
    setIsSaved(Boolean(saved));
  }, [saved]);

  async function toggle() {
    if (busy) return;

    // A phone has no hover, so a tap shows the reason instead of doing nothing.
    if (!isSaved && blockedReason) {
      setMessage(blockedReason);
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const result = await setSaved(kind, id, !isSaved);
      setIsSaved(result.saved); // the server's answer is the truth
    } catch (err) {
      setMessage(
        err.code === "CONFLICT" ? `You can keep up to 200 saved ${kind}. Remove one first.`
        : err.code === "RATE_LIMITED" ? "Too many actions. Try again later."
        : err.message
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={"sb" + (small ? " small" : "")}>
      <button type="button" className={"sb-btn" + (isSaved ? " active" : "")}
        onClick={toggle} aria-pressed={isSaved}
        aria-label={isSaved ? "Remove from saved" : "Save"}
        title={isSaved ? "Saved" : "Save"}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
        </svg>
      </button>
      {message && <span className="sb-message">{message}</span>}
    </div>
  );
}

export default SaveButton;