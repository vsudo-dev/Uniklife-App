"use client";

/**
 * "New message" composer — pick a recipient, open (or reuse) the DM.
 * The header button used to be a dead control with no onClick.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Search, UserRound } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { startChatWith, useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type PersonHit = {
  id: string;
  name: string;
  handle?: string;
  role?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

export function NewMessageDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const meId = useStore((st) => st.authUser?.id);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PersonHit[]>([]);
  const [loading, setLoading] = useState(false);
  const reqRef = useRef(0);

  const load = useCallback(
    async (term: string) => {
      if (!supabase) return;
      const seq = ++reqRef.current;
      setLoading(true);
      let query = supabase
        .from("profiles")
        .select("id, name, handle, role, company, city, avatar_url")
        .limit(14);
      const t = term.trim();
      if (t) {
        // Escape PostgREST-significant chars so a comma/paren can't break the filter.
        const safe = t.replace(/[,()%]/g, " ").trim();
        if (safe) query = query.or(`name.ilike.%${safe}%,handle.ilike.%${safe}%`);
      } else {
        query = query.order("trust_score", { ascending: false, nullsFirst: false });
      }
      const { data } = await query;
      if (seq !== reqRef.current) return; // stale response
      const list = (data ?? [])
        .map((r) => {
          const row = r as Record<string, unknown>;
          return {
            id: s(row.id),
            name: s(row.name, "Member"),
            handle: s(row.handle) || undefined,
            role: s(row.role) || undefined,
            company: s(row.company) || undefined,
            city: s(row.city) || undefined,
            avatarUrl: s(row.avatar_url) || undefined,
          } satisfies PersonHit;
        })
        .filter((x) => x.id && x.id !== meId);
      setRows(list);
      setLoading(false);
    },
    [meId],
  );

  useEffect(() => {
    if (!open) return;
    setQ("");
    setRows([]);
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void load(q), 250);
    return () => clearTimeout(t);
  }, [q, open, load]);

  function pick(p: PersonHit) {
    startChatWith(p.name, {
      userId: p.id,
      role: p.role,
      company: p.company,
      city: p.city,
    });
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title="New message" sub="Find a person and start a private conversation">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people by name or @handle…"
            aria-label="Search people"
            className="input h-11 w-full !pl-10"
          />
        </div>

        {loading && rows.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Searching…
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-ink-3">
            <UserRound className="size-6" />
            <p className="text-[13px]">{q.trim() ? "No one matches that search." : "No people to show yet."}</p>
          </div>
        ) : (
          <ul className="max-h-[46vh] space-y-1 overflow-y-auto">
            {rows.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => pick(p)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition",
                    "hover:bg-card-2 focus-visible:bg-card-2 focus-visible:outline-none",
                  )}
                >
                  <Avatar name={p.name} src={p.avatarUrl} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-bold">{p.name}</span>
                    <span className="block truncate text-[11.5px] text-ink-3">
                      {[p.role, p.company, p.city].filter(Boolean).join(" · ") ||
                        (p.handle ? `@${p.handle}` : "Member")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
