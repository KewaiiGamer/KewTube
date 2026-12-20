import Link from "next/link";

import { Avatar } from "./avatar";
import { formatCount, formatDate, formatDuration } from "./format";
import type { VideoCardData } from "./view-models";

export function VideoCard({ video, priority = false, compact = false }: {
  video: VideoCardData;
  priority?: boolean;
  compact?: boolean;
}) {
  const thumbnail = video.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
  const watchHref = `/watch/${encodeURIComponent(video.id)}`;
  const channelHref = video.channelId ? `/channel/${encodeURIComponent(video.channelId)}` : null;
  const duration = formatDuration(video.durationSeconds);
  const date = formatDate(video.publishedAt);

  return (
    <article className={`video-card${compact ? " video-card--compact" : ""}`}>
      <Link className="video-card__thumbnail" href={watchHref} aria-label={video.title}>
        <img src={thumbnail} alt="" loading={priority ? "eager" : "lazy"} />
        {duration ? <span className="duration-badge">{duration}</span> : null}
      </Link>
      <div className="video-card__body">
        {channelHref ? (
          <Link className="video-card__avatar-link" href={channelHref} aria-label={video.channelTitle}>
            <Avatar src={video.channelAvatarUrl} name={video.channelTitle} size={compact ? 30 : 36} />
          </Link>
        ) : <Avatar src={video.channelAvatarUrl} name={video.channelTitle} size={compact ? 30 : 36} />}
        <div className="video-card__details">
          <h3 className="video-card__title"><Link href={watchHref}>{video.title}</Link></h3>
          {channelHref ? (
            <Link className="video-card__channel" href={channelHref}>{video.channelTitle}</Link>
          ) : <span className="video-card__channel">{video.channelTitle}</span>}
          <p className="video-card__meta">
            {formatCount(video.viewCount)} views{date ? ` • ${date}` : ""}
          </p>
        </div>
      </div>
    </article>
  );
}
