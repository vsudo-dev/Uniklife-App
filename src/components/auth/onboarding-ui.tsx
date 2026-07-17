"use client";

import type { LucideIcon } from "lucide-react";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/store";

/** Product-style field label (sentence case, not shouty uppercase). */
export function ObLabel({
  icon: Icon,
  children,
  optional,
}: {
  icon?: LucideIcon;
  children: React.ReactNode;
  optional?: boolean;
}) {
  return (
    <span className="ub-ob-label">
      {Icon ? <Icon className="size-3.5 shrink-0 opacity-70" strokeWidth={2} /> : null}
      <span>{children}</span>
      {optional ? (
        <span className="font-medium text-ink-3/90">optional</span>
      ) : null}
    </span>
  );
}

export const SIGNUP_PHASES = [
  { id: "account", label: "Account" },
  { id: "profile", label: "Business" },
  { id: "network", label: "Network" },
  { id: "ready", label: "Ready" },
] as const;

export type SignupPhaseId = (typeof SIGNUP_PHASES)[number]["id"];

export function phaseForStepIndex(step: number): SignupPhaseId {
  if (step <= 2) return "account";
  if (step <= 10) return "profile";
  if (step <= 13) return "network";
  return "ready";
}

export function ObPhaseRail({
  phase,
  className,
}: {
  phase: SignupPhaseId;
  className?: string;
}) {
  const active = SIGNUP_PHASES.findIndex((p) => p.id === phase);
  return (
    <div className={cn("ub-ob-phase-rail", className)} role="list" aria-label="Signup progress">
      {SIGNUP_PHASES.map((p, i) => {
        const state = i < active ? "done" : i === active ? "active" : "todo";
        return (
          <div
            key={p.id}
            role="listitem"
            className={cn("ub-ob-phase", `ub-ob-phase--${state}`)}
            aria-current={state === "active" ? "step" : undefined}
          >
            <span className="ub-ob-phase-dot" aria-hidden />
            <span className="ub-ob-phase-copy">
              <span className="ub-ob-phase-label">{p.label}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ObProgress({
  step,
  total,
  phase,
}: {
  step: number;
  total: number;
  phase?: SignupPhaseId;
}) {
  const pct = Math.round((step / Math.max(1, total - 1)) * 100);
  const currentPhase = phase ?? phaseForStepIndex(step);
  return (
    <div className="ub-ob-progress-wrap space-y-3">
      <ObPhaseRail phase={currentPhase} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-[12px] font-medium text-ink-3">
          Step <span className="tabular-nums font-semibold text-ink-2">{Math.min(step + 1, total)}</span>
          <span className="text-ink-3"> of {total}</span>
        </span>
        <span className="text-[12px] font-semibold tabular-nums text-brand">{pct}%</span>
      </div>
      <div className="ub-ob-progress" aria-hidden>
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ObStep({
  stepKey,
  children,
  className,
  dir = "forward",
}: {
  stepKey: string | number;
  children: React.ReactNode;
  className?: string;
  dir?: "forward" | "back";
}) {
  return (
    <div
      key={stepKey}
      className={cn(
        "ub-ob-step space-y-4",
        dir === "back" && "ub-ob-step--back",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ChipSelect({
  options,
  selected,
  multi,
  max,
  minHint,
  onToggle,
}: {
  options: readonly string[];
  selected: string[];
  multi?: boolean;
  max?: number;
  minHint?: number;
  onToggle: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const on = selected.includes(opt);
          return (
            <button
              key={opt}
              type="button"
              onClick={() => {
                if (!on && multi && max && selected.length >= max) {
                  toast(`Select up to ${max}`, "info");
                  return;
                }
                onToggle(opt);
              }}
              className={cn(
                "ub-ob-chip inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-left leading-none",
                on
                  ? "ub-ob-chip-on border border-transparent bg-brand text-white"
                  : "border border-line bg-card text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
              )}
            >
              {on ? (
                <span className="flex size-4 items-center justify-center rounded-full bg-white/20">
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
              ) : null}
              {opt}
            </button>
          );
        })}
      </div>
      {minHint != null && (
        <p
          className={cn(
            "text-[12px] font-medium tabular-nums",
            selected.length >= minHint ? "text-success" : "text-ink-3",
          )}
        >
          {selected.length}/{minHint} minimum
          {selected.length >= minHint ? " · ready" : ""}
        </p>
      )}
    </div>
  );
}

export function StepNav({
  onBack,
  onNext,
  onSkip,
  nextLabel = "Continue",
  skipLabel = "Skip all for now",
  loading,
  disabled,
}: {
  onBack?: () => void;
  onNext: () => void;
  onSkip?: () => void;
  nextLabel?: string;
  skipLabel?: string;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2.5 pt-2">
      <div className="flex items-center gap-2.5">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            disabled={loading}
            className={cn(btn("soft", "md"), "size-11 shrink-0 !px-0")}
            aria-label="Back"
          >
            <ArrowLeft className="size-4" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onNext}
          disabled={loading || disabled}
          className={cn(
            btn("primary", "md", "min-h-11 flex-1 gap-2"),
            "ub-ob-nav-next disabled:opacity-40",
          )}
        >
          {loading ? <Loader2 className="size-4 animate-spin" /> : null}
          <span>{nextLabel}</span>
          {!loading ? <ArrowRight className="size-4 opacity-90" /> : null}
        </button>
      </div>
      {onSkip ? (
        <button
          type="button"
          onClick={onSkip}
          disabled={loading}
          className="ub-ob-skip w-full py-1.5 text-center"
        >
          {skipLabel}
        </button>
      ) : null}
    </div>
  );
}

export function SelectRow({
  selected,
  title,
  sub,
  tag,
  icon: Icon,
  onClick,
}: {
  selected: boolean;
  title: string;
  sub?: string;
  tag?: string;
  icon: LucideIcon;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "ub-ob-row flex w-full items-center gap-3 rounded-[14px] border px-3 py-2.5 text-left",
        selected
          ? "border-brand/35 bg-brand/[0.06]"
          : "border-line bg-card hover:bg-card-2/80",
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-[12px]",
          selected ? "bg-brand/12 text-brand" : "bg-card-2 text-ink-3",
        )}
      >
        <Icon className="size-[18px]" strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold tracking-tight text-ink">
          {title}
        </span>
        {sub ? (
          <span className="mt-0.5 block truncate text-[12px] text-ink-3">{sub}</span>
        ) : null}
      </span>
      {tag ? (
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
            selected ? "bg-brand/12 text-brand" : "bg-card-2 text-ink-3",
          )}
        >
          {tag}
        </span>
      ) : null}
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full border",
          selected
            ? "border-brand bg-brand text-white"
            : "border-line bg-card text-transparent",
        )}
      >
        <Check className="size-3" strokeWidth={3} />
      </span>
    </button>
  );
}

export function ObTrustStrip() {
  return (
    <div className="ub-ob-trust">
      {[
        { k: "GST", v: "Verified trade" },
        { k: "B2B", v: "Business only" },
        { k: "AI", v: "Smart feed" },
      ].map((t) => (
        <div key={t.k} className="ub-ob-trust-item">
          <span className="ub-ob-trust-k">{t.k}</span>
          <span className="ub-ob-trust-v">{t.v}</span>
        </div>
      ))}
    </div>
  );
}
