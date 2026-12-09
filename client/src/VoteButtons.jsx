import "./VoteButtons.css";
import { useState, useEffect } from "react";
import { setVote, clearVote } from "./auth";

// A lightbulb. A dim one with a slash is "not helpful".
export function Bulb({ off }) {
  return (
    <svg className="vb-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
      <path d="M10 19h4M10.5 21.5h3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

// kind = "posts" or "comments". disabledReason = a message when this person cannot vote.
function VoteButtons({ kind, id, score, myVote, disabledReason = "", small = false }) {
  const [current, setCurrent] = useState({ score, myVote });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // If the parent brings fresh numbers (for example after a reload), use them.
  useEffect(() => {
    setCurrent({ score, myVote });
  }, [score, myVote]);

  async function choose(value) {
    if (busy) return;

    // A phone has no hover, so a tap shows the reason instead of doing nothing.
    if (disabledReason) {
      setMessage(disabledReason);
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      // Tapping the vote you already gave takes it back.
      const result =
        current.myVote === value ? await clearVote(kind, id) : await setVote(kind, id, value);
      setCurrent({ score: result.score, myVote: result.myVote });
    } catch (err) {
      setMessage(err.code === "RATE_LIMITED" ? "Too many votes. Try again later." : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={"vb" + (small ? " small" : "") + (disabledReason ? " disabled" : "")}
      title={disabledReason}>
      <button type="button" className={"vb-btn" + (current.myVote === 1 ? " up active" : " up")}
        onClick={() => choose(1)} aria-pressed={current.myVote === 1}
        aria-label="Mark as helpful" title="Helpful">
        <Bulb />
      </button>

      <span className="vb-score" title="Score">{current.score}</span>

      <button type="button" className={"vb-btn" + (current.myVote === -1 ? " down active" : " down")}
        onClick={() => choose(-1)} aria-pressed={current.myVote === -1}
        aria-label="Mark as not helpful" title="Not helpful">
        <Bulb off />
      </button>

      {message && <span className="vb-message">{message}</span>}
    </div>
  );
}

export default VoteButtons;