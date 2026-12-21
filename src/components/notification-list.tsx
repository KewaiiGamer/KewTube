import Link from "next/link";
import { useId } from "react";

import type { NotificationItem } from "@/lib/types";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

function dateKey(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "unknown" : date.toISOString().slice(0, 10);
}

function dateLabel(key: string): string {
  if (key === "unknown") return "Unknown date";
  return dateFormatter.format(new Date(`${key}T00:00:00Z`));
}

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
