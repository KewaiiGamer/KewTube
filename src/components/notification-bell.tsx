"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { BellIcon, CloseIcon } from "./icons";
import { NotificationList } from "./notification-list";
import type { NotificationItem } from "@/lib/types";

export function NotificationBell() {
  const pathname = usePathname();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load notifications");
      const data = await response.json() as { notifications: NotificationItem[] };
      setItems(data.notifications);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load notifications");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, pathname]);

  return (
    <div className="notification-bell">
      <button
        className="icon-button"
        type="button"
        aria-label="Notification history"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <BellIcon />
      </button>
      {open ? (
        <div className="notification-panel" role="region" aria-label="Notification history">
          <div className="notification-panel__header">
            <h2>Notifications</h2>
            <button className="icon-button" type="button" aria-label="Close notifications" onClick={() => setOpen(false)}>
              <CloseIcon />
            </button>
          </div>
          {error ? <p className="notification-panel__error" role="status">{error}</p> : null}
          {!error && items.length === 0 ? <p className="notification-panel__empty">No notifications yet.</p> : null}
          {!error && items.length > 0 ? <NotificationList items={items} onSelect={() => setOpen(false)} /> : null}
        </div>
      ) : null}
    </div>
  );
}
