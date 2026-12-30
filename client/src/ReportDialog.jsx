import "./ReportDialog.css";
import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { reportItem } from "./auth";
import { useUser } from "./UserContext";
import { REASONS } from "./reportReasons";

// A friendly sentence for each thing the server can answer.
function explain(err, what) {
  switch (err.code) {
    case "CONFLICT": return `You already reported this ${what}. The moderators will look at it.`;
    case "FORBIDDEN": return `You can't report your own ${what}.`;
    case "NOT_FOUND": return `This ${what} is no longer available.`;
    case "RATE_LIMITED": return "You reached the limit of 10 reports per hour. Please try again later.";
    default: return err.message;
  }
}

// The box itself. kind = "posts" or "comments".
function ReportDialog({ kind, id, onClose }) {
  const user = useUser();
  const what = kind === "posts" ? "post" : "comment";

  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // Esc closes the box, and the page behind must not scroll while it is open.
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = oldOverflow;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const text = details.trim();
    const problems = {};
    if (!reason) problems.reason = "Choose a reason.";
    if (reason === "other" && !text) problems.details = "Tell us what is wrong.";
    if (Object.keys(problems).length > 0) {
      setFieldErrors(problems);
      return;
    }

    setBusy(true);
    try {
      await reportItem(kind, id, reason, text);
      setDone(true);
    } catch (err) {
      setError(err);
      setFieldErrors(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  // The box is drawn straight into <body> (a "portal"), so no parent element, such as
  // a link, can catch its clicks.
  return createPortal(
    <div className="rp-overlay" onClick={onClose}>
      <div className="rp-card" role="dialog" aria-modal="true" aria-label={"Report this " + what}
        onClick={(e) => e.stopPropagation()}>
        <button type="button" className="rp-close" aria-label="Close" onClick={onClose}>×</button>

        {done && (
          <div className="rp-center">
            <h2>Salamat!</h2>
            <p>The moderators will look at it. Your report is anonymous.</p>
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </div>
        )}

        {!done && !user.schoolVerified && (
          <div className="rp-center">
            <h2>Report this {what}</h2>
            <p>Only school-verified accounts can report.</p>
            <p><Link to="/school" onClick={onClose}>Verify your school account</Link></p>
          </div>
        )}

        {!done && user.schoolVerified && (
          <form onSubmit={handleSubmit}>
            <h2>Report this {what}</h2>
            <p className="rp-note">Your report is anonymous. The author is never told.</p>

            <div className="rp-options">
              {REASONS.map((r) => (
                <label key={r.value} className={"rp-option" + (reason === r.value ? " active" : "")}>
                  <input type="radio" name="reason" value={r.value}
                    checked={reason === r.value} onChange={() => setReason(r.value)} />
                  <span>
                    <strong>{r.label}</strong>
                    <small>{r.hint}</small>
                  </span>
                </label>
              ))}
            </div>
            {fieldErrors.reason && <p className="rp-error">{fieldErrors.reason}</p>}

            <textarea rows={3} maxLength={500} value={details}
              placeholder={reason === "other" ? "What is wrong? (required)" : "Add details (optional)"}
              onChange={(e) => setDetails(e.target.value)} />
            {fieldErrors.details && <p className="rp-error">{fieldErrors.details}</p>}

            {error && <p className="rp-error">{explain(error, what)}</p>}
            {error?.code === "SCHOOL_NOT_VERIFIED" && (
              <p className="rp-error"><Link to="/school" onClick={onClose}>Verify your school account</Link>, then try again.</p>
            )}

            <div className="rp-actions">
              <button type="button" className="btn outline" onClick={onClose} disabled={busy}>Cancel</button>
              <button className="btn" disabled={busy}>{busy ? "Sending..." : "Send report"}</button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}

// The button that opens the box. A flag icon under a post, or a text link in a comment.
export function ReportButton({ kind, id, asLink = false }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {asLink ? (
        <button type="button" className="cm-link" onClick={() => setOpen(true)}>Report</button>
      ) : (
        <button type="button" className="rp-btn" aria-label="Report" title="Report"
          onClick={() => setOpen(true)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
          </svg>
        </button>
      )}
      {open && <ReportDialog kind={kind} id={id} onClose={() => setOpen(false)} />}
    </>
  );
}

export default ReportDialog;