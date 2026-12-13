// A YouTube video id is exactly 11 characters: letters, digits, "_" and "-"
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

// Finds the video id in a YouTube link, or returns null.
// Handles: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/shorts/ID, youtube.com/embed/ID
function getYoutubeId(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^(www|m)\\./, "");
  let id = null;

  if (host === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com") {
    const parts = url.pathname.split("/");
    if (parts[1] === "watch") id = url.searchParams.get("v");
    else if (parts[1] === "shorts" || parts[1] === "embed") id = parts[2] ?? null;
  }

  return id !== null && VIDEO_ID.test(id) ? id : null;
}

// The `linkPreview` of the contract (section 14), or null when the link is not YouTube.
// It only BUILDS an address; it never downloads anything from the internet.
function getLinkPreview(link) {
  if (!link) return null;
  const id = getYoutubeId(link);
  if (!id) return null;

  return {
    provider: "youtube",
    type: "video",
    thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
  };
}

module.exports = { getLinkPreview };