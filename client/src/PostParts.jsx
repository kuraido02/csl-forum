import "./Home.css"; // the .fd-* styles live here
import { Link } from "react-router-dom";
import { fileUrl } from "./auth";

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

// One post in a list (the feed and the profile's Posts tab).
export function PostCard({ post }) {
  const image = fileUrl(post.imageUrl);
  const when = new Date(post.publishedAt || post.createdAt).toLocaleDateString();

  return (
    <article className="fd-post">
      <div className="fd-meta">
        <Author author={post.author} />
        <span>•</span>
        <span>{when}</span>
        <span className="fd-pill">{post.organization.code}</span>
      </div>

      <h2><Link to={"/posts/" + post.id}>{post.title}</Link></h2>

      {post.excerpt && (
        <p className="fd-excerpt">
          {post.excerpt}{post.excerpt.length >= 300 ? "…" : ""}
        </p>
      )}

      {image && <img className="fd-image" src={image} alt="" />}

      {post.linkUrl && (
        <a className="fd-link" href={post.linkUrl} target="_blank" rel="noopener noreferrer">
          🔗 {domainOf(post.linkUrl)}
        </a>
      )}
    </article>
  );
}