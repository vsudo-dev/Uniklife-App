"use client";

/**
 * Start something: a private conversation with one person, or a group.
 *
 * Groups only — a broadcast channel carries the platform's voice, and 0173
 * refuses to create one for anybody but staff, so offering it here would be a
 * button that always fails.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Search, UserRound, Users, X } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { createGroupConversation } from "@/lib/chat";
import { selectConversation, startChatWith, toast, useStore } from "@/lib/store";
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

type Mode = "person" | "group";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

export function NewMessageDialog({
  open,
  onClose,
  initialMode = "person",
}: {
  open: boolean;
  onClose: () => void;
  initialMode?: Mode;
}) {
  const meId = useStore((st) => st.authUser?.id);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<PersonHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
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
    setMode(initialMode);
    setQ("");
    setRows([]);
    setPicked({});
    setTitle("");
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void load(q), 250);
    return () => clearTimeout(t);
  }, [q, open, load]);

  function pickPerson(p: PersonHit) {
    if (mode === "group") {
      setPicked((prev) => {
        const next = { ...prev };
        if (next[p.id]) delete next[p.id];
        else next[p.id] = p.name;
        return next;
      });
      return;
    }
    startChatWith(p.name, {
      userId: p.id,
      role: p.role,
      company: p.company,
      city: p.city,
    });
    onClose();
  }

  const memberIds = Object.keys(picked);

  async function createGroup() {
    if (busy) return;
    if (!title.trim()) {
      toast("Give the group a name", "info");
      return;
    }
    setBusy(true);
    const res = await createGroupConversation({ title, memberIds });
    setBusy(false);
    if (res.error && !res.id) {
      toast(res.error, "danger");
      return;
    }
    if (res.error) toast(res.error, "danger");
    if (res.id) {
      selectConversation(res.id);
      toast(`${title.trim()} is ready`, "success");
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "group" ? "New group" : "New message"}
      sub={
        mode === "group"
          ? "Name it, then add the people who belong in it"
          : "Find a person and start a private conversation"
      }
    >
      <div className="space-y-3">
        <div className="flex gap-1 rounded-xl bg-card-2/70 p-1">
          {(
            [
              { id: "person", label: "Person", icon: UserRound },
              { id: "group", label: "Group", icon: Users },
            ] as const
          ).map((t) => {
            const on = mode === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setMode(t.id)}
                aria-pressed={on}
                className={cn(
                  "flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-bold transition",
                  on ? "bg-ink text-card" : "text-ink-3 hover:bg-card hover:text-ink",
                )}
              >
                <Icon className="size-3.5" strokeWidth={2} />
                {t.label}
              </button>
            );
          })}
        </div>

        {mode === "group" ? (
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Group name"
            aria-label="Group name"
            maxLength={80}
            className="input h-11 w-full"
          />
        ) : null}

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <input
            autoFocus={mode === "person"}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people by name or @handle…"
            aria-label="Search people"
            className="input h-11 w-full !pl-10"
          />
        </div>

        {mode === "group" && memberIds.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {memberIds.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  setPicked((p) => {
                    const next = { ...p };
                    delete next[id];
                    return next;
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-[11.5px] font-semibold text-brand"
              >
                {picked[id]}
                <X className="size-3" strokeWidth={2.4} />
              </button>
            ))}
          </div>
        ) : null}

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
          <ul className="max-h-[40vh] space-y-1 overflow-y-auto">
            {rows.map((p) => {
              const on = !!picked[p.id];
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => pickPerson(p)}
                    aria-pressed={mode === "group" ? on : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition",
                      on ? "bg-brand/[0.08]" : "hover:bg-card-2 focus-visible:bg-card-2",
                      "focus-visible:outline-none",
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
              );
            })}
          </ul>
        )}

        {mode === "group" ? (
          <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
            <p className="text-[11.5px] text-ink-3">
              {memberIds.length
                ? `${memberIds.length} ${memberIds.length === 1 ? "person" : "people"} · you will be the owner`
                : "You can add people now or later"}
            </p>
            <button
              type="button"
              onClick={() => void createGroup()}
              disabled={busy || !title.trim()}
              className={btn("primary", "sm")}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Users className="size-3.5" />}
              Create group
            </button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
