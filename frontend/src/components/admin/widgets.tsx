"use client";

import { useState } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import { ArrowDownRight, ArrowUpRight } from "@/components/ui/icons";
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
    <div className={cn("card min-w-0 p-4", className)}>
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
        <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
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
  icon?: LucideIcon | React.ComponentType<{ className?: string }>;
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

/* ------------------------------ trend chart ------------------------------- */

/**
 * Area + line trend with a hover readout.
 *
 * Hand-rolled SVG rather than a chart library: this is the only chart in the
 * console and the whole thing is ~70 lines, where recharts is ~90KB of JS for the
 * same two paths.
 *
 * The svg uses preserveAspectRatio="none" so the path stretches to any container
 * width without measuring it, and vector-effect="non-scaling-stroke" so that
 * stretch does not also scale the stroke into a wedge. Hover maps pointer x
 * through the element's own rect, which stays correct under that distortion.
 */
export function TrendChart({
  data,
  tone = "brand",
  height = 160,
  format,
  className,
}: {
  data: { label: string; value: number }[];
  tone?: Tone;
  height?: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const hex = RING_HEX[tone];
  const n = data.length;

  if (n === 0) {
    return (
      <div className={cn("grid place-items-center text-[12px] text-ink-3", className)} style={{ height }}>
        No data in this range.
      </div>
    );
  }

  // A flat series must not collapse to a zero-height area, so the domain always
  // spans at least 1. Baseline is pinned to 0 — starting the y-axis at the
  // minimum would make small absolute changes look like cliffs.
  const max = Math.max(...data.map((d) => d.value), 1);
  const W = 100;
  const H = 40;
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - (v / max) * H;

  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(d.value)}`).join(" ");
  const area = `${line} L${x(n - 1)},${H} L${x(0)},${H} Z`;
  const active = hover != null ? data[hover] : null;
  const id = `grad-${tone}`;

  return (
    <div className={cn("relative", className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="w-full touch-none"
        style={{ height }}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          if (r.width <= 0) return;
          const t = (e.clientX - r.left) / r.width;
          setHover(Math.min(n - 1, Math.max(0, Math.round(t * (n - 1)))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hex} stopOpacity="0.35" />
            <stop offset="100%" stopColor={hex} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${id})`} />
        <path
          d={line}
          fill="none"
          stroke={hex}
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {hover != null && (
          <>
            <line
              x1={x(hover)}
              y1="0"
              x2={x(hover)}
              y2={H}
              stroke={hex}
              strokeWidth="1"
              strokeOpacity="0.4"
              vectorEffect="non-scaling-stroke"
            />
            {/* r is in viewBox units on a distorted axis, so a circle would render
                as an ellipse — a tiny non-scaling-stroke cross-hair reads cleanly
                at any width instead. */}
            <line
              x1={x(hover)}
              y1={y(data[hover].value)}
              x2={x(hover)}
              y2={y(data[hover].value)}
              stroke={hex}
              strokeWidth="6"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
      </svg>

      {active ? (
        <div className="pointer-events-none absolute top-0 right-0 rounded-lg bg-card-2 px-2 py-1 text-right">
          <p className="text-[11px] font-extrabold">{format ? format(active.value) : active.value}</p>
          <p className="text-[10px] text-ink-3">{active.label}</p>
        </div>
      ) : (
        <div className="mt-1 flex justify-between text-[10px] text-ink-3">
          <span>{data[0].label}</span>
          <span>{data[n - 1].label}</span>
        </div>
      )}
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

export function Table({ head, children }: { head: (React.ReactNode)[]; children: React.ReactNode }) {
  return (
    <div className="card overflow-hidden">
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-line">
              {head.map((h, i) => (
                <th key={typeof h === "string" ? h : i} className="whitespace-nowrap px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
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
