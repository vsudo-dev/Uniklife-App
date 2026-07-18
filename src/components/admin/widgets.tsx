import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/* ------------------------------ status pills ------------------------------ */

export type Tone = "success" | "warning" | "danger" | "info" | "muted" | "ai" | "brand";

export const TONE: Record<Tone, string> = {
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-danger/10 text-danger",
  info: "bg-analytics/10 text-analytics",
  muted: "bg-card-2 text-ink-3",
  ai: "bg-ai/10 text-ai",
  brand: "bg-brand/10 text-brand",
};

export function Pill({ children, tone = "muted", className }: { children: React.ReactNode; tone?: Tone; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", TONE[tone], className)}>{children}</span>;
}

/* --------------------------------- panel ---------------------------------- */

export function Panel({
  title,
  sub,
  action,
  children,
  className,
}: {
  title?: string;
  sub?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("card p-4", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-bold">{title}</h3>}
            {sub && <p className="mt-0.5 text-[11px] text-ink-3">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

export function SectionHead({ title, sub, actions }: { title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight">{title}</h1>
        {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/* ---------------------------------- KPI ----------------------------------- */

export function Kpi({
  label,
  value,
  delta,
  up,
  icon: Icon,
  tone = "brand",
}: {
  label: string;
  value: string;
  delta?: string;
  up?: boolean;
  icon?: LucideIcon;
  tone?: Tone;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        {Icon && (
          <span className={cn("flex size-8 items-center justify-center rounded-lg", TONE[tone])}>
            <Icon className="size-4" />
          </span>
        )}
        {delta && (
          <span className={cn("inline-flex items-center gap-0.5 text-[11px] font-bold", up ? "text-success" : "text-danger")}>
            {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
            {delta}
          </span>
        )}
      </div>
      <p className="mt-2.5 text-xl font-extrabold tracking-tight">{value}</p>
      <p className="text-[11px] text-ink-3">{label}</p>
    </div>
  );
}

/* ------------------------------- mini chart ------------------------------- */

export function MiniBars({ data, tone = "brand", className }: { data: number[]; tone?: Tone; className?: string }) {
  const max = Math.max(...data, 1);
  const fill = tone === "ai" ? "bg-ai" : tone === "success" ? "bg-success" : tone === "warning" ? "bg-warning" : "bg-brand";
  return (
    <div className={cn("flex h-16 items-end gap-1", className)}>
      {data.map((d, i) => (
        <span key={i} className={cn("flex-1 rounded-t", fill)} style={{ height: `${Math.max(6, (d / max) * 100)}%`, opacity: 0.45 + (i / data.length) * 0.55 }} />
      ))}
    </div>
  );
}

/* Conic health ring — hardcoded token hexes so the gradient is theme-independent;
   the track uses translucent slate that reads on both light and dark surfaces. */
const RING_HEX: Record<Tone, string> = {
  success: "#10B981",
  warning: "#F59E0B",
  danger: "#EF4444",
  info: "#0891B2",
  ai: "#7C3AED",
  brand: "#2563EB",
  muted: "#94A3B8",
};

export function Donut({ value, tone = "success", label }: { value: number; tone?: Tone; label?: string }) {
  return (
    <div className="relative grid size-20 place-items-center">
      <div className="size-20 rounded-full" style={{ background: `conic-gradient(${RING_HEX[tone]} ${value}%, rgb(148 163 184 / 0.18) 0)` }} />
      <div className="absolute grid size-14 place-items-center rounded-full bg-card">
        <span className="text-sm font-extrabold">{value}</span>
        {label && <span className="text-[9px] text-ink-3">{label}</span>}
      </div>
    </div>
  );
}

/* --------------------------------- table ---------------------------------- */

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="card overflow-hidden">
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-line">
              {head.map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">{children}</tbody>
        </table>
      </div>
    </div>
  );
}
