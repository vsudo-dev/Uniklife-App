"use client";

import type { AdminUserActivity } from "@/lib/admin-user";

const fmt = (v?: string | null) =>
  v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";

const show = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "—";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
};

/** "field: before → after" lines for an edit, or the note text for note events. */
function detail(e: AdminUserActivity): string[] {
  const oldV = e.old_value ?? null;
  const newV = e.new_value ?? null;
  if (/^Note /.test(e.action)) {
    const lines: string[] = [];
    if (oldV && typeof oldV.body === "string" && newV && typeof newV.body === "string") {
      lines.push(`Before: ${show(oldV.body)}`, `After: ${show(newV.body)}`);
    } else {
      const body = (newV?.body ?? oldV?.body ?? e.meta?.preview) as unknown;
      if (body) lines.push(show(body));
    }
    return lines;
  }
  if (oldV && newV) {
    return Object.keys(newV)
      .filter((k) => k !== "updated_at")
      .map((k) => `${k.replace(/_/g, " ")}: ${show(oldV[k])} → ${show(newV[k])}`);
  }
  return [];
}

/* The activity log: who did what, when, why, and what changed. Used for both a
   member and a business — the data comes from the platform audit log, so the same
   entries also appear under Security & Audit. */
export function ActivityTimeline({
  events,
  footer,
}: {
  events: AdminUserActivity[];
  footer?: { label: string; when: string };
}) {
  if (events.length === 0 && !footer) {
    return <p className="py-4 text-center text-[13px] text-ink-3">No activity recorded yet.</p>;
  }
  return (
    <div className="space-y-0">
      {events.map((e, i) => {
        const lines = detail(e);
        const last = i === events.length - 1 && !footer;
        return (
          <div key={e.id || i} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className="mt-1 size-2.5 shrink-0 rounded-full bg-brand" />
              {!last ? <span className="w-px flex-1 bg-line" /> : null}
            </div>
            <div className="min-w-0 pb-3.5">
              <p className="text-[13px] font-semibold">{e.action}</p>
              <p className="text-[11px] text-ink-3">
                {fmt(e.created_at)}
                {e.actor_name ? ` · by ${e.actor_name}` : ""}
                {e.reason ? ` · “${e.reason}”` : ""}
              </p>
              {lines.length > 0 && (
                <div className="mt-1 space-y-0.5 rounded-lg bg-card-2 px-2.5 py-1.5 text-[11.5px] text-ink-2">
                  {lines.slice(0, 8).map((l, j) => (
                    <p key={j} className="break-words">
                      {l}
                    </p>
                  ))}
                  {lines.length > 8 && <p className="text-ink-3">+{lines.length - 8} more</p>}
                </div>
              )}
            </div>
          </div>
        );
      })}
      {footer && (
        <div className="flex gap-3">
          <div className="flex flex-col items-center">
            <span className="mt-1 size-2.5 shrink-0 rounded-full bg-success" />
          </div>
          <div className="pb-1">
            <p className="text-[13px] font-semibold">{footer.label}</p>
            <p className="text-[11px] text-ink-3">{footer.when || "—"}</p>
          </div>
        </div>
      )}
    </div>
  );
}
