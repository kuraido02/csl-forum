import "./Home.css"; // the .fd-* styles live here
import { Link } from "react-router-dom";
import { fileUrl } from "./auth";
import { useUser } from "./UserContext";
import VoteButtons from "./VoteButtons";
import Gallery, { postImages } from "./Gallery";
import SaveButton from "./SaveButton";
import { ReportButton } from "./ReportDialog";

// "https://www.youtube.com/watch?v=1" -> "youtube.com"
export function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// The author's name and avatar, with a small card that opens on hover or tap.
export function Author({ author }) {
  // A deleted account has no username: the contract shows it as [deleted].
  if (!author || !author.username) {
    return <span className="fd-name">[deleted]</span>;
  }
  const avatar = fileUrl(author.avatarUrl);
  const who = author.displayName || author.username;

  return (
    // tabIndex={0} lets a tap or the keyboard focus it, which opens the card on phones
    <span className="fd-author" tabIndex={0}>
      <span className="fd-avatar">
        {avatar ? <img src={avatar} alt="" /> : who[0].toUpperCase()}
      </span>
      <Link className="fd-name" to={"/u/" + author.username}>{who}</Link>

      <span className="fd-hover">
        <strong>{who}</strong>
        <span>u/{author.username}</span>
        {author.course && <span>{author.course.code} — {author.course.name}</span>}
        {author.schoolYear && <span>S.Y. {author.schoolYear}</span>}
        {author.yearLevel && <span>Year {author.yearLevel}</span>}
      </span>
    </span>
  );
}

// The row under a post: the lightbulb votes and the comment count.
export function PostActions({ post }) {
  const user = useUser(); // the logged-in user, from App.jsx

  // The backend adds score and commentCount in round C3. Until then,
  // the bulbs stay hidden and the comment link shows no number.
  const hasVotes = typeof post.score === "number";
  const count = post.commentCount;

  const own = Boolean(user) && post.author && post.author.id === user.id;
  let disabledReason = "";
  if (!user) disabledReason = "Log in to vote.";
  else if (!user.schoolVerified) disabledReason = "Verify your school account to vote.";
  else if (own) disabledReason = "You can't vote on your own post.";

  return (
    <div className="fd-footer">
      {hasVotes && (
        <VoteButtons kind="posts" id={post.id} score={post.score} myVote={post.myVote}
          disabledReason={disabledReason} />
      )}

      <Link className="fd-comments" to={"/posts/" + post.id + "#comments"}
        title={typeof count === "number" ? count + (count === 1 ? " comment" : " comments") : "Comments"}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-4 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
        </svg>
        <span>{typeof count === "number" ? count : "Comments"}</span>
      </Link>

      {typeof post.saved === "boolean" && (
        <SaveButton kind="posts" id={post.id} saved={post.saved}
          blockedReason={
            !user ? "Log in to save."
            : !user.schoolVerified ? "Verify your school account to save."
            : ""
          } />
      )}

      {user && !own && <ReportButton kind="posts" id={post.id} />}
    </div>
  );
}

// One comment shown under a post in a list. The whole box is one link to the comments.
function PreviewComment({ post }) {
  const c = post.previewComment;
  const who = c.author?.displayName || c.author?.username || "[deleted]";
  const avatar = fileUrl(c.author?.avatarUrl);

  return (
    <Link className="fd-preview" to={"/posts/" + post.id + "#comments"}>
      <span className="fd-avatar">
        {avatar ? <img src={avatar} alt="" /> : who[0].toUpperCase()}
      </span>
      <span className="fd-preview-text">
        <strong>{who}</strong>{" "}
        {c.body ? c.body + (c.body.length >= 200 ? "…" : "") : "📷 Picture"}
      </span>
    </Link>
  );
}

// The link under a post. A YouTube link shows its thumbnail with a play button;
// any other link is a plain text link.
export function LinkBlock({ post }) {
  if (!post.linkUrl) return null;

  if (post.linkPreview && post.linkPreview.thumbnailUrl) {
    return (
      <a className="fd-video" href={post.linkUrl} target="_blank" rel="noopener noreferrer">
        <img src={post.linkPreview.thumbnailUrl} alt="" loading="lazy" />
        <span className="fd-play" aria-hidden="true">▶</span>
        <span className="fd-video-site">{domainOf(post.linkUrl)}</span>
      </a>
    );
  }

  return (
    <a className="fd-link" href={post.linkUrl} target="_blank" rel="noopener noreferrer">
      🔗 {domainOf(post.linkUrl)}
    </a>
  );
}

// One post in a list (the feed and the profile's Posts tab).
export function PostCard({ post }) {
  const when = new Date(post.publishedAt || post.createdAt).toLocaleDateString();

  return (
    <article className="fd-post">
      <div className="fd-meta">
        <Author author={post.author} />
        <span>•</span>
        <span>{when}</span>
        <Link className="fd-pill" to={"/organizations/" + post.organization.code}>
          {post.organization.code}
        </Link>
      </div>

      <h2><Link to={"/posts/" + post.id}>{post.title}</Link></h2>

      {post.excerpt && (
        <p className="fd-excerpt">
          {post.excerpt}{post.excerpt.length >= 300 ? "…" : ""}
        </p>
      )}

      <Gallery images={postImages(post)} />
      <LinkBlock post={post} />

      <PostActions post={post} />
      {post.previewComment && <PreviewComment post={post} />}
    </article>
  );
}