"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, Plus, Settings2 } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import {
  listMyBusinesses,
  roleLabel,
  setActiveBusinessId,
  type MyBusiness,
} from "@/lib/business-profiles";
import { useMyPlanLabel } from "@/lib/tier-tag";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function BusinessSwitcher({
  compact = false,
  className,
  /** When true, selecting a business only switches active id (stays on manage page). */
  stayOnManage = false,
  /**
   * "full" (default) renders the usual avatar + name + role/plan trigger.
   * "link" renders a compact text button instead — for placements that
   * already show that identity elsewhere (e.g. the workspace sidebar's own
   * business header), so the current business isn't repeated twice in a row.
   * "chip" matches the account avatar beside it in the top bar: logo, name,
   * chevron, nothing else. Role and plan belong on the businesses screen,
   * where there is room to read them.
   */
  trigger = "full",
}: {
  compact?: boolean;
  className?: string;
  stayOnManage?: boolean;
  trigger?: "full" | "link" | "chip";
}) {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  // The plan is the account's, the same one the sidebar badges. Every business in
  // the list shares it — it is not a per-business attribute.
  const planText = useMyPlanLabel();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<MyBusiness[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  /* The panel is portaled to <body> so it escapes the sidebar's backdrop-blur
     stacking context and overflow — otherwise it renders *under* the main
     header bar. Position is computed from the trigger rect, with viewport
     collision handling (flip up when there's no room below). */
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(
    null,
  );

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const width = Math.min(288, Math.max(r.width, 240)); // 288px = 18rem
      const gap = 6;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = r.left;
      if (left + width > vw - 8) left = vw - 8 - width; // clamp to right edge
      if (left < 8) left = 8;
      const estimated = 340; // approx panel height for flip decision
      const up = r.bottom + gap + estimated > vh - 8 && r.top - gap - estimated > 8;
      setPos({ top: up ? r.top - gap : r.bottom + gap, left, width, up });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true); // capture: any scrolling ancestor
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  // Close on Escape while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const biz = await listMyBusinesses(authUser?.id);
        if (!active) return;
        setList(biz);
        const stored =
          typeof window !== "undefined" ? window.localStorage.getItem("ub-active-business") : null;
        const pick = stored && biz.some((b) => b.id === stored) ? stored : biz[0]?.id ?? null;
        setActiveId(pick);
      } catch {
        if (active) setList([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  const current = list.find((b) => b.id === activeId) ?? list[0] ?? null;

  async function switchTo(b: MyBusiness) {
    setActiveId(b.id);
    await setActiveBusinessId(b.id, authUser?.id);
    setOpen(false);
    if (!stayOnManage) {
      const slug = b.slug || b.id;
      router.push(`/businesses/${encodeURIComponent(slug)}/settings`);
    }
  }

  if (!list.length && !authUser) return null;

  return (
    <div className={cn("relative", className)}>
      {trigger === "link" ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-center gap-1 rounded-[10px] py-1.5 text-[11px] font-bold text-ink-3 transition hover:bg-card-2 hover:text-ink"
          aria-expanded={open}
          aria-haspopup="listbox"
        >
          {list.length > 1 ? "Switch business" : "Manage businesses"}
          <ChevronDown className="size-3 shrink-0" />
        </button>
      ) : trigger === "chip" ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "group flex w-full items-center gap-1.5 rounded-full p-0.5 pr-1 transition",
            "hover:bg-card-2 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none",
            open && "bg-card-2 ring-2 ring-brand/20",
          )}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={
            current ? `Business: ${current.name || "Business"}. Switch business.` : "Select business"
          }
        >
          {current ? (
            <Avatar
              name={current.name || "Business"}
              src={current.logoUrl || undefined}
              size={32}
              shape="squircle"
            />
          ) : (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-card-2 text-ink-3">
              <Building2 className="size-4" />
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-left text-[13px] font-semibold tracking-tight text-ink">
            {current?.name || (list.length ? "Select business" : "Add business")}
          </span>
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-ink-3 transition",
              open && "rotate-180 text-ink",
            )}
            strokeWidth={2.25}
          />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={cn(
            "flex min-h-9 w-full items-center gap-2 rounded-[12px] border border-line bg-card px-2.5 py-2 text-left transition hover:border-line-strong",
            compact && "justify-center px-2",
          )}
          aria-expanded={open}
          aria-haspopup="listbox"
        >
          {current ? (
            <>
              <Avatar
                name={current.name || "Business"}
                src={current.logoUrl || undefined}
                size={compact ? 28 : 32}
                shape="squircle"
              />
              {!compact && (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-bold tracking-tight">
                    {current.name || "Business"}
                  </span>
                  <span className="block truncate text-[10px] text-ink-3">
                    {roleLabel(current.role)}
                    {planText ? ` · ${planText}` : ""}
                  </span>
                </span>
              )}
            </>
          ) : (
            <>
              <Building2 className="size-4 text-ink-3" />
              {!compact && (
                <span className="text-[12px] font-semibold text-ink-2">
                  {list.length ? "Select business" : "No businesses yet"}
                </span>
              )}
            </>
          )}
          {!compact && <ChevronDown className="size-3.5 shrink-0 text-ink-3" />}
        </button>
      )}

      {open && pos && typeof document !== "undefined" &&
        createPortal(
          <>
            <button
              type="button"
              className="fixed inset-0 z-[70] cursor-default"
              aria-label="Close"
              onClick={() => setOpen(false)}
            />
            <div
              style={{
                position: "fixed",
                top: pos.top,
                left: pos.left,
                width: pos.width,
                transform: pos.up ? "translateY(-100%)" : undefined,
                maxHeight: "min(24rem, calc(100vh - 1rem))",
              }}
              className="z-[71] overflow-y-auto overscroll-contain rounded-[14px] border border-line bg-card p-1.5 shadow-lift scrollbar-thin"
              role="listbox"
            >
            <p className="px-2.5 py-1.5 text-[10px] font-bold tracking-wide text-ink-3 uppercase">
              {stayOnManage ? "Your businesses" : "Switch business"}
            </p>
            {list.length === 0 ? (
              <p className="px-2.5 py-3 text-[12px] text-ink-3">Create a business to get started.</p>
            ) : (
              list.map((b) => {
                const on = b.id === (activeId || current?.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    onClick={() => void switchTo(b)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition",
                      on ? "bg-brand/10" : "hover:bg-card-2",
                    )}
                  >
                    <Avatar
                      name={b.name || "Business"}
                      src={b.logoUrl || undefined}
                      size={30}
                      shape="squircle"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-bold">
                        {b.name || "Business"}
                      </span>
                      <span className="block truncate text-[10px] text-ink-3">
                        {roleLabel(b.role)}
                        {planText ? ` · ${planText}` : ""}
                        {b.verified ? " · Verified" : ""}
                      </span>
                    </span>
                    {on && <Check className="size-3.5 text-brand" />}
                  </button>
                );
              })
            )}
            <div className="my-1 border-t border-line" />
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-[12px] font-semibold hover:bg-card-2"
              onClick={() => {
                setOpen(false);
                router.push("/businesses/new");
              }}
            >
              <Plus className="size-3.5 text-brand" /> Create business
            </button>
            {!stayOnManage && (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-[12px] font-semibold hover:bg-card-2"
                onClick={() => {
                  setOpen(false);
                  router.push("/businesses");
                }}
              >
                <Settings2 className="size-3.5 text-ink-3" /> Manage businesses
              </button>
            )}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
