import Link from "next/link";
import { useId } from "react";

import { Avatar } from "./avatar";
import { dateKey, dateLabel, timeFormatter } from "./date-grouping";
import type { NotificationItem } from "@/lib/types";

export function NotificationList({ items, onSelect }: {
  items: NotificationItem[];
  onSelect?: () => void;
}) {
  const idPrefix = useId();
  const groups = new Map<string, NotificationItem[]>();
  for (const item of items) {
    const key = dateKey(item.createdAt);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }

  return (
    <div className="notification-groups">
      {Array.from(groups.entries()).map(([date, groupItems]) => (
        <section className="notification-group" key={date} aria-labelledby={`${idPrefix}-notification-date-${date}`}>
          <h3 className="notification-group__date" id={`${idPrefix}-notification-date-${date}`}>{dateLabel(date)}</h3>
          <ul className="notification-list">
            {groupItems.map((item) => (
              <li className="notification-item" key={item.id}>
                <div className="notification-item__body">
                  {item.channel ? (
                    <Link className="notification-item__channel" href={item.channel.href ?? `/channel/${encodeURIComponent(item.channel.id)}`} onClick={onSelect}>
                      <Avatar src={item.channel.avatarUrl} name={item.channel.name} size={20} />
                      <span>{item.channel.name}</span>
                    </Link>
                  ) : null}
                  {item.video ? (
                    <Link className="notification-item__video" href={item.video.href ?? `/watch/${encodeURIComponent(item.video.id)}`} onClick={onSelect}>
                      <img src={item.video.thumbnailUrl || `https://i.ytimg.com/vi/${encodeURIComponent(item.video.id)}/hqdefault.jpg`} alt="" />
                      <span>{item.video.title}</span>
                    </Link>
                  ) : null}
                  {item.href ? (
                    <Link href={item.href} onClick={onSelect}>{item.message}</Link>
                  ) : <span>{item.message}</span>}
                  <span className="notification-item__meta">
                    <time dateTime={item.createdAt}>{timeFormatter.format(new Date(item.createdAt))}</time>
                    {item.status ? <span className="notification-item__status">{item.status}</span> : null}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
