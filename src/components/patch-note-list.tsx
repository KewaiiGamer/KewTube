import { useId } from "react";

import type { PatchNote } from "@/lib/types";
import { dateKey, dateLabel, timeFormatter } from "./date-grouping";
import { patchNoteScreenshots } from "./patch-note-screenshots";

function imageSource(image: { src: string } | string): string {
  return typeof image === "string" ? image : image.src;
}

export function PatchNoteList({ items }: { items: PatchNote[] }) {
  const idPrefix = useId();
  const groups = new Map<string, PatchNote[]>();
  for (const item of items) {
    const key = dateKey(item.createdAt);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }

  return (
    <div className="notification-groups">
      {Array.from(groups.entries()).map(([date, groupItems]) => (
        <section className="notification-group" key={date} aria-labelledby={`${idPrefix}-patch-date-${date}`}>
          <h3 className="notification-group__date" id={`${idPrefix}-patch-date-${date}`}>
            {dateLabel(date)}
          </h3>
          <ul className="notification-list">
            {groupItems.map((item) => (
              <li className="notification-item" key={item.id}>
                <div className="notification-item__body">
                  <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
                  <span className="notification-item__meta">
                    <time dateTime={item.createdAt}>{timeFormatter.format(new Date(item.createdAt))}</time>
                    <span className="notification-item__status">{item.type}</span>
                  </span>
                  {item.body ? <p className="patch-note-item__body-text">{item.body}</p> : null}
                  {item.screenshot ? (
                    <div className="patch-note-item__screenshots">
                      {patchNoteScreenshots[item.screenshot].map((image) => {
                        const src = imageSource(image);
                        return <img key={src} src={src} alt={`${item.title} screenshot`} loading="lazy" />;
                      })}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
