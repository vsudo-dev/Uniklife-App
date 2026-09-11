"use client";

import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import {
  Sunrise,
  Footprints,
  Droplet,
  Dumbbell,
  BookOpen,
  PenLine,
  SmartphoneNfc,
  Megaphone,
  BarChart3,
  GraduationCap,
  Check,
  Circle,
  X,
  ChevronLeft,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  sunrise: Sunrise,
  footprints: Footprints,
  droplet: Droplet,
  dumbbell: Dumbbell,
  "book-open": BookOpen,
  "pen-line": PenLine,
  "smartphone-off": SmartphoneNfc,
  megaphone: Megaphone,
  "bar-chart": BarChart3,
  "graduation-cap": GraduationCap,
};

export function HabitIcon({ name, size = 18 }: { name: string; size?: number }) {
  const I = ICONS[name] ?? Circle;
  return <I size={size} strokeWidth={2} aria-hidden />;
}

export { Check, X, ChevronLeft, ChevronRight };

export function Button({
  variant = "default",
  size,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "danger"; size?: "sm" | "icon" }) {
  const cls = ["tk-btn", variant === "primary" && "tk-btn-primary", variant === "danger" && "tk-btn-danger", size === "sm" && "tk-btn-sm", size === "icon" && "tk-btn-icon"]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={cls} {...rest}>
      {children}
    </button>
  );
}

export function Badge({ tone = "muted", children }: { tone?: "muted" | "success" | "warning" | "danger" | "primary"; children: ReactNode }) {
  return <span className={`tk-badge${tone === "muted" ? "" : ` tk-badge-${tone}`}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: "pending" | "approved" | "rejected" | "open" | "locked" | null | undefined }) {
  if (status === "approved") return <Badge tone="success">Approved</Badge>;
  if (status === "rejected") return <Badge tone="danger">To redo</Badge>;
  if (status === "pending") return <Badge tone="warning">In review</Badge>;
  if (status === "locked") return <Badge>Locked</Badge>;
  return <Badge tone="primary">Open</Badge>;
}

/** Eyebrow + title + sub header shared by every tracker screen. */
export function ScreenHeader({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="tk-head">
      <p className="tk-eyebrow">{eyebrow}</p>
      <h1 className="tk-h1">{title}</h1>
      {sub ? <div className="tk-muted">{sub}</div> : null}
    </div>
  );
}

/** Section divider: uppercase label left, muted count right. */
export function Section({ title, count }: { title: string; count?: string }) {
  return (
    <div className="tk-section">
      <span>{title}</span>
      {count ? <span>{count}</span> : null}
    </div>
  );
}

export function Ring({ ratio, label }: { ratio: number; label: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio));
  return (
    <div className="tk-ring" role="img" aria-label={label}>
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r={r} fill="none" stroke="var(--tk-surface-alt)" strokeWidth="8" />
        <circle cx="48" cy="48" r={r} fill="none" stroke="var(--tk-primary)" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} />
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function Bar({ ratio }: { ratio: number }) {
  return (
    <div className="tk-bar">
      <i style={{ width: `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%` }} />
    </div>
  );
}

/** A bottom sheet on phones, a centred dialog on wider screens. Escape and backdrop close it. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="tk-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tk-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="tk-between" style={{ marginBottom: 12 }}>
          <h2 className="tk-h2">{title}</h2>
          <Button size="icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="tk-empty">{children}</div>;
}

export function Avatar({ url, name }: { url: string | null | undefined; name: string }) {
  if (url) return <img className="tk-avatar" src={url} alt="" />;
  return (
    <div className="tk-avatar" style={{ display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}
