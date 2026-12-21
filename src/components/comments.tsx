import { Avatar } from "./avatar";
import { EmptyState } from "./empty-state";
import { formatCount, formatDate } from "./format";
import { CommentIcon, GhostIcon, ThumbUpIcon } from "./icons";
import type { CommentData } from "./view-models";

function CommentItem({ comment, replies }: { comment: CommentData; replies: CommentData[] }) {
  const date = formatDate(comment.publishedAt);
  return (
    <article className="comment">
      <Avatar src={comment.authorProfileImageUrl} name={comment.authorName} size={40} />
      <div className="comment__content">
        <div className="comment__byline">
          <strong>{comment.authorName || "YouTube user"}</strong>
          {comment.deletedAt ? (
            <span className="comment__deleted"><GhostIcon />Deleted on YouTube</span>
          ) : date ? <span>{date}</span> : null}
        </div>
        <p className={comment.deletedAt ? "comment__text comment__text--deleted" : "comment__text"}>
          {comment.deletedAt ? "This comment was deleted on YouTube." : comment.text || "No comment text available."}
        </p>
        <div className="comment__meta">
          {comment.likeCount !== null ? <span><ThumbUpIcon />{formatCount(comment.likeCount)}</span> : null}
          {comment.replyCount && comment.replyCount > 0 ? <span><CommentIcon />{formatCount(comment.replyCount)} replies</span> : null}
        </div>
        {replies.length > 0 ? (
          <details className="comment-replies">
            <summary>{replies.length} {replies.length === 1 ? "reply" : "replies"}</summary>
            <div className="comment-replies__list">
              {replies.map((reply) => (
                <div className="comment comment--reply" key={reply.id}>
                  <Avatar src={reply.authorProfileImageUrl} name={reply.authorName} size={32} />
                  <div className="comment__content">
                    <div className="comment__byline">
                      <strong>{reply.authorName || "YouTube user"}</strong>
                      {formatDate(reply.publishedAt) ? <span>{formatDate(reply.publishedAt)}</span> : null}
                    </div>
                    <p className="comment__text">{reply.text || "No reply text available."}</p>
                    {reply.likeCount !== null ? <span className="comment__like"><ThumbUpIcon />{formatCount(reply.likeCount)}</span> : null}
                  </div>
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </div>
    </article>
  );
}

export function Comments({ comments, isLive, error }: {
  comments: CommentData[];
  isLive: boolean;
  error?: string | null;
}) {
  const ids = new Set(comments.map((comment) => comment.id));
  const topLevel = comments.filter((comment) => !comment.parentId || !ids.has(comment.parentId));
  const repliesByParent = new Map<string, CommentData[]>();
  for (const comment of comments) {
    if (!comment.parentId) continue;
    const replies = repliesByParent.get(comment.parentId) ?? [];
    replies.push(comment);
    repliesByParent.set(comment.parentId, replies);
  }

  return (
    <section className="comments-section" aria-labelledby="comments-heading">
      <div className="comments-section__heading">
        <h2 id="comments-heading">{comments.length} Comments</h2>
        <span className="source-badge">{isLive ? "Live from YouTube" : "Saved backup"}</span>
      </div>
      {error ? <div className="notice notice--warning"><span>{error}</span></div> : null}
      {topLevel.length === 0 ? (
        <EmptyState
          compact
          title="No comments available"
          message={isLive ? "YouTube did not return any comments for this video." : "Back up this video to save its comments and replies."}
        />
      ) : (
        <div className="comment-list">
          {topLevel.map((comment) => (
            <CommentItem key={comment.id} comment={comment} replies={repliesByParent.get(comment.id) ?? []} />
          ))}
        </div>
      )}
    </section>
  );
}
