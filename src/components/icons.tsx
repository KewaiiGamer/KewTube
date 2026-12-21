import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const defaults = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: "false" as const,
};

export function MenuIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
}
export function SearchIcon(props: IconProps) {
  return <svg {...defaults} {...props}><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.2 4.2" /></svg>;
}
export function HomeIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" /></svg>;
}
export function LibraryIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l4-1 3 15-4 1z" /></svg>;
}
export function CompassIcon(props: IconProps) {
  return <svg {...defaults} {...props}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></svg>;
}
export function DownloadIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M12 3v12m-5-5 5 5 5-5M5 21h14" /></svg>;
}
export function PlusIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M12 5v14M5 12h14" /></svg>;
}
export function UserIcon(props: IconProps) {
  return <svg {...defaults} {...props}><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4.2 3.4-6 8-6s7.2 1.8 8 6" /></svg>;
}
export function ShieldIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>;
}
export function KeyIcon(props: IconProps) {
  return <svg {...defaults} {...props}><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M16 7l3 3M19 4l2 2" /></svg>;
}
export function CloseIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="m6 6 12 12M18 6 6 18" /></svg>;
}
export function ThumbUpIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M7 10v10H3V10zM7 19h10.2a2 2 0 0 0 2-1.6l1.3-6A2 2 0 0 0 18.5 9H14l1-4c.3-1.5-.8-3-2.5-3L7 10" /></svg>;
}
export function ThumbDownIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M7 14V4H3v10zM7 5h10.2a2 2 0 0 1 2 1.6l1.3 6a2 2 0 0 1-1.8 2.4H14l1 4c.3 1.5-.8 3-2.5 3L7 14" /></svg>;
}
export function ShareIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M14 5l7 5-7 5v-3c-5 0-8 1.5-10 5 0-6 3-10 10-10z" /></svg>;
}
export function SaveIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M6 3h12v18l-6-4-6 4z" /></svg>;
}
export function PlayIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="m8 5 11 7-11 7z" /></svg>;
}
export function ExternalLinkIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M14 4h6v6M20 4l-9 9M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" /></svg>;
}
export function CommentIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M4 4h16v12H8l-4 4z" /></svg>;
}
export function ActivityIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>;
}
export function BellIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>;
}
export function PatchNotesIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>;
}
export function GhostIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M5 21V10a7 7 0 0 1 14 0v11l-3-2-2 2-2-2-2 2-2-2-3 2Z" /><path d="M9 10h.01M15 10h.01" /></svg>;
}
export function AlertIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="M12 3 2.5 20h19zM12 9v5M12 17.5v.1" /></svg>;
}
export function CheckIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="m5 12 4 4L19 6" /></svg>;
}
export function ChevronRightIcon(props: IconProps) {
  return <svg {...defaults} {...props}><path d="m9 5 7 7-7 7" /></svg>;
}
