import { getInitials } from "./format";

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
  eager?: boolean;
}

export function Avatar({ src, name, size = 36, className = "", eager = false }: AvatarProps) {
  const label = name || "KewTube user";
  if (src) {
    return (
      <img
        className={`avatar ${className}`.trim()}
        src={src}
        alt={`${label} avatar`}
        width={size}
        height={size}
        loading={eager ? "eager" : "lazy"}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`avatar avatar--fallback ${className}`.trim()}
      aria-label={`${label} avatar`}
      style={{ width: size, height: size, fontSize: Math.max(12, size * 0.34) }}
    >
      {getInitials(name)}
    </span>
  );
}
