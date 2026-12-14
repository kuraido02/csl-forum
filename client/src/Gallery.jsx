import "./Gallery.css";
import { useState, useEffect, useRef } from "react";
import { fileUrl } from "./auth";

// The pictures of a post or comment as a list. Falls back to the old single imageUrl.
export function postImages(item) {
  if (Array.isArray(item.images)) return item.images;
  return item.imageUrl ? [{ id: 0, url: item.imageUrl }] : [];
}

// The full-screen viewer. Esc closes it, the arrow keys (or a swipe) change picture.
function Lightbox({ images, start, onClose }) {
  const [index, setIndex] = useState(start);
  const touchStart = useRef(null);
  const count = images.length;

  const prev = () => setIndex((i) => (i - 1 + count) % count);
  const next = () => setIndex((i) => (i + 1) % count);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    }
    window.addEventListener("keydown", onKey);
    // The page behind must not scroll while the viewer is open.
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = oldOverflow;
    };
  }, [count]);

  function handleTouchEnd(e) {
    if (touchStart.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStart.current;
    touchStart.current = null;
    if (count > 1 && Math.abs(dx) > 50) (dx > 0 ? prev : next)();
  }

  return (
    <div className="gl-overlay" role="dialog" aria-modal="true" aria-label="Pictures"
      onClick={onClose}
      onTouchStart={(e) => { touchStart.current = e.touches[0].clientX; }}
      onTouchEnd={handleTouchEnd}>
      <button type="button" className="gl-close" aria-label="Close" onClick={onClose}>×</button>

      {count > 1 && (
        <button type="button" className="gl-nav prev" aria-label="Previous picture"
          onClick={(e) => { e.stopPropagation(); prev(); }}>‹</button>
      )}

      <img className="gl-big" src={fileUrl(images[index].url)} alt=""
        onClick={(e) => e.stopPropagation()} />

      {count > 1 && (
        <button type="button" className="gl-nav next" aria-label="Next picture"
          onClick={(e) => { e.stopPropagation(); next(); }}>›</button>
      )}
      {count > 1 && <span className="gl-count">{index + 1} / {count}</span>}
    </div>
  );
}

// The grid: 1 picture is shown large; 2 to 5 form a grid. A tap opens the viewer.
function Gallery({ images }) {
  const [open, setOpen] = useState(null); // the index of the open picture, or null
  if (!images || images.length === 0) return null;

  const shown = images.slice(0, 5);

  return (
    <>
      <div className={"gl-grid n" + shown.length}>
        {shown.map((img, i) => (
          <button type="button" key={i + "-" + img.id} className="gl-cell"
            aria-label={"Open picture " + (i + 1)} onClick={() => setOpen(i)}>
            <img src={fileUrl(img.url)} alt="" loading="lazy" />
            {/\.gif$/i.test(img.url) && <span className="gl-tag">GIF</span>}
          </button>
        ))}
      </div>

      {open !== null && (
        <Lightbox images={shown} start={open} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

export default Gallery;