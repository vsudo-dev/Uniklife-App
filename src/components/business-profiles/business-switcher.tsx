"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronDown, Plus, Settings2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import {
  listMyBusinesses,
  planLabel,
  roleLabel,
  setActiveBusinessId,
  type MyBusiness,
} from "@/lib/business-profiles";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function BusinessSwitcher({
  compact = false,
  className,
  /** When true, selecting a business only switches active id (stays on manage page). */
  stayOnManage = false,
}: {
  compact?: boolean;
  className?: string;
  stayOnManage?: boolean;
}) {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<MyBusiness[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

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
      router.push(`/businesses/${encodeURIComponent(slug)}/workspace`);
    }
  }

  if (!list.length && !authUser) return null;

  return (
    <div className={cn("relative", className)}>
      <button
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
                  {roleLabel(current.role)} · {planLabel(current.planKey || "free")}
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

      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close"
            onClick={() => setOpen(false)}
          />
          <div
            className="absolute top-full left-0 z-50 mt-1.5 w-[min(100vw-2rem,18rem)] rounded-[14px] border border-line bg-card p-1.5 shadow-lift"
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
                        {roleLabel(b.role)} · {planLabel(b.planKey || "free")}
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
        </>
      )}
    </div>
  );
}
