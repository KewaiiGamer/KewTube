import type { StaticImageData } from "next/image";

import emptyDesktopDark from "../../docs/screenshots/api-keys/02-empty-desktop-dark-1280x800.png";
import emptyDesktopLight from "../../docs/screenshots/api-keys/01-empty-desktop-light-1280x800.png";
import phone360Light from "../../docs/screenshots/api-keys/07-phone-nav-360-light.png";
import populatedDesktopDark from "../../docs/screenshots/api-keys/06-populated-desktop-dark-1280x800.png";
import populatedDesktopLight from "../../docs/screenshots/api-keys/05-populated-desktop-light-1280x800.png";
import tokenDesktopDark from "../../docs/screenshots/api-keys/04-one-time-token-desktop-dark-1280x800.png";
import tokenDesktopLight from "../../docs/screenshots/api-keys/03-one-time-token-desktop-light-1280x800.png";

export const patchNoteScreenshots: Record<"api-keys" | "downloads" | "notifications", StaticImageData[]> = {
  "api-keys": [emptyDesktopLight, emptyDesktopDark, tokenDesktopLight, tokenDesktopDark, populatedDesktopLight, populatedDesktopDark, phone360Light],
  downloads: [populatedDesktopLight, populatedDesktopDark, phone360Light],
  notifications: [emptyDesktopLight, emptyDesktopDark, phone360Light],
};
