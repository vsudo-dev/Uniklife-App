"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CornerDownLeft, History, Search, Users } from "@/components/ui/icons";
import { lockBodyScroll } from "@/lib/dom";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { SHORTCUT_HELP, filterCommands, type Command } from "./admin-commands";

type PersonHit = { id: string; name: string; email: string; phone: string };
type Row = { key: string; label: string; hint?: string; keys?: string; href: string; kind: "page" | "do" | "person" | "recent" };

const RECENT_KEY = "admin-recent-v1";

export function readRecent(): { href: string; label: string }[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.href === "string" && typeof x.label === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function rememberVisit(href: string, label: string) {
  try {
    const next = [{ href, label }, ...readRecent().filter((r) => r.href !== href)].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* private mode — recents are a convenience */
  }
}

/** Ctrl/Cmd+K: jump to any page or tab, run a common action, or find a member by name, email or phone. */
export function AdminCommandPalette({
  open,
  onClose,
  commands,
  onGo,
  canSearchMembers,
}: {
  open: boolean;
  onClose: () => void;
  commands: Command[];
  onGo: (href: string, label: string) => void;
  canSearchMembers: boolean;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [people, setPeople] = useState<PersonHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [recent, setRecent] = useState<{ href: string; label: string }[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    setPeople([]);
    setRecent(readRecent());
    return lockBodyScroll();
  }, [open]);

  // Members: debounced, only once there is something to search for.
  useEffect(() => {
    const term = query.trim().replace(/[,()%]/g, " ").trim();
    if (!open || !canSearchMembers || !supabase || term.length < 2) {
      setPeople([]);
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    const t = window.setTimeout(async () => {
      const { data } = await supabase!
        .from("profiles")
        .select("id, name, email, phone")
        .or(["name", "email", "phone", "handle"].map((c) => `${c}.ilike.%${term}%`).join(","))
        .order("created_at", { ascending: false })
        .limit(6);
      if (!live) return;
      setPeople(((data ?? []) as Partial<PersonHit>[]).map((p) => ({ id: String(p.id), name: p.name || "Member", email: p.email || "", phone: p.phone || "" })));
      setSearching(false);
    }, 220);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [query, open, canSearchMembers]);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const q = query.trim();
    if (!q) for (const r of recent) out.push({ key: `r:${r.href}`, label: r.label, hint: "Recent", href: r.href, kind: "recent" });
    for (const c of filterCommands(commands, q, q ? 10 : 12)) {
      out.push({ key: c.id, label: c.label, hint: c.hint, keys: c.keys, href: c.href, kind: c.group === "Do" ? "do" : "page" });
    }
    for (const p of people) {
      out.push({
        key: `p:${p.id}`,
        label: p.name,
        hint: [p.email, p.phone].filter(Boolean).join(" · "),
        href: `/admin/people?section=members&q=${encodeURIComponent(p.email || p.phone || p.name)}`,
        kind: "person",
      });
    }
    return out;
  }, [commands, query, people, recent]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open || typeof document === "undefined") return null;

  function run(r: Row | undefined) {
    if (!r) return;
    onGo(r.href, r.label);
    onClose();
  }

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-start justify-center bg-black/45 px-3 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search the admin panel"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-card shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(rows.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            run(rows[active]);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search className="size-4 shrink-0 text-ink-3" />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="admin-palette-list"
            aria-activedescendant={rows[active] ? `admin-palette-${active}` : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, run an action, or find a member…"
            className="h-12 w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3"
          />
          <kbd className="hidden shrink-0 rounded-md border border-line bg-card-2 px-1.5 py-0.5 text-[10px] font-semibold text-ink-3 sm:block">Esc</kbd>
        </div>

        <div ref={listRef} id="admin-palette-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-1.5">
          {rows.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px] text-ink-3">{searching ? "Searching…" : `Nothing matches “${query.trim()}”.`}</p>
          ) : (
            rows.map((r, i) => (
              <button
                key={r.key}
                id={`admin-palette-${i}`}
                data-idx={i}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => run(r)}
                className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] transition", i === active ? "bg-brand/10 text-ink" : "text-ink-2")}
              >
                {r.kind === "person" ? <Users className="size-4 shrink-0 text-ink-3" /> : r.kind === "recent" ? <History className="size-4 shrink-0 text-ink-3" /> : <ArrowRight className="size-4 shrink-0 text-ink-3" />}
                <span className="min-w-0 flex-1 truncate">
                  <span className={cn("font-semibold", i === active && "text-brand")}>{r.label}</span>
                  {r.hint && <span className="ml-2 text-[11px] text-ink-3">{r.hint}</span>}
                </span>
                {r.kind === "do" && <span className="shrink-0 rounded-md bg-card-2 px-1.5 py-0.5 text-[10px] font-semibold text-ink-3">Action</span>}
                {r.kind === "person" && <span className="shrink-0 rounded-md bg-card-2 px-1.5 py-0.5 text-[10px] font-semibold text-ink-3">Member</span>}
                {r.keys && <kbd className="shrink-0 rounded-md border border-line bg-card-2 px-1.5 py-0.5 font-mono text-[10px] text-ink-3">{r.keys}</kbd>}
              </button>
            ))
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-line bg-card-2/60 px-4 py-2 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1"><kbd className="rounded border border-line bg-card px-1">↑</kbd><kbd className="rounded border border-line bg-card px-1">↓</kbd> move</span>
          <span className="inline-flex items-center gap-1"><CornerDownLeft className="size-3" /> open</span>
          <span className="ml-auto">Press <kbd className="rounded border border-line bg-card px-1">?</kbd> anywhere for all shortcuts</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The `?` cheat sheet. */
export function ShortcutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      unlock();
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 px-3 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" className="w-full max-w-lg rounded-2xl border border-line bg-card p-5 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="text-[15px] font-extrabold text-ink">Keyboard shortcuts</h2>
        <p className="mb-3 text-[12px] text-ink-3">Shortcuts are ignored while you are typing in a field.</p>
        <dl className="divide-y divide-line">
          {SHORTCUT_HELP.map((s) => (
            <div key={s.keys} className="flex items-start justify-between gap-4 py-2">
              <dd className="text-[13px] text-ink-2">{s.does}</dd>
              <dt className="shrink-0 rounded-md border border-line bg-card-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-2">{s.keys}</dt>
            </div>
          ))}
        </dl>
        <button type="button" onClick={onClose} className="mt-4 rounded-xl bg-card-2 px-3 py-1.5 text-[12px] font-semibold text-ink-2 hover:text-ink">
          Close
        </button>
      </div>
    </div>,
    document.body,
  );
}
