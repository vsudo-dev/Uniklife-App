"use client";

import { useState } from "react";
import type { DailySubmissionRow, ExemptionRow, WeeklyProgressRow } from "@uniklife/tracker-core";
import { useReviewQueue, useSubmissionFiles, useTracker, type QueueScope } from "@uniklife/tracker-data";
import { Avatar, Button, Empty, StatusBadge, TrackerTheme } from "@uniklife/tracker-ui-web";

const SCOPE_COPY: Record<QueueScope, { title: string; empty: string; what: string }> = {
  weekly: {
    title: "Weekly proofs",
    empty: "No weekly proofs are waiting. Approved and sent-back weeks show up when you include reviewed work.",
    what: "A member finished a coached week and sent proof.",
  },
  daily: {
    title: "Daily proofs",
    empty: "No daily proofs are waiting.",
    what: "A member attached proof to a habit or to a whole day.",
  },
  exemptions: {
    title: "Days off",
    empty: "No day-off requests are waiting.",
    what: "A member asked for days that should not break their streak.",
  },
};

/**
 * One coaching queue. The admin shell owns which queue is open, so this does
 * not draw a second set of the same tabs. Sending work back requires a note:
 * a member who is told "rejected" with nothing else cannot fix it.
 */
export function ReviewQueue({ scope, initialScope = "weekly" }: { scope?: QueueScope; initialScope?: QueueScope }) {
  const active = scope ?? initialScope;
  const { isStaff, config } = useTracker();
  const [showAll, setShowAll] = useState(false);
  const q = useReviewQueue(active, { includeReviewed: showAll });
  const nav = config.ports.nav;
  const copy = SCOPE_COPY[active];

  if (!isStaff) {
    return (
      <TrackerTheme>
        <Empty>You need the tracker review permission to open this queue.</Empty>
      </TrackerTheme>
    );
  }

  const waiting = q.items.filter((row) => {
    const status = active === "exemptions" ? (row as ExemptionRow).status : (row as WeeklyProgressRow | DailySubmissionRow).proof_status;
    return status === "pending";
  }).length;

  return (
    <TrackerTheme>
      <header className="tk-pagehead">
        <h2 className="tk-h2">{copy.title}</h2>
        <p className="tk-muted">
          {q.loading ? "Loading the queue…" : showAll ? `${q.items.length} shown, including ones already reviewed.` : `${waiting} waiting. ${copy.what}`}
        </p>
      </header>

      <label className="tk-row tk-muted" style={{ margin: "4px 0 8px" }}>
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
        Include reviewed
      </label>

      {q.error && <div className="tk-error">{q.error}</div>}
      {!q.loading && q.items.length === 0 && <Empty>{copy.empty}</Empty>}

      <div className="tk-card" style={{ padding: "4px 16px" }}>
        {q.items.map((row) => {
          const p = q.profiles[row.user_id];
          const name = p?.name ?? "Member";
          const status = active === "exemptions" ? (row as ExemptionRow).status : (row as WeeklyProgressRow | DailySubmissionRow).proof_status;
          const when = describe(active, row, config.habits);
          const note = active === "exemptions" ? (row as ExemptionRow).reason : active === "weekly" ? (row as WeeklyProgressRow).proof_note : (row as DailySubmissionRow).note;
          return (
            <article key={row.id} className="tk-review">
              <div className="tk-between" style={{ alignItems: "flex-start" }}>
                <div className="tk-row" style={{ alignItems: "flex-start", minWidth: 0 }}>
                  <Avatar url={p?.avatarUrl} name={name} />
                  <div style={{ minWidth: 0 }}>
                    <strong>
                      <nav.Link route="admin.participant" params={{ id: row.user_id }}>
                        {name}
                      </nav.Link>
                    </strong>
                    <div className="tk-muted">{when}</div>
                  </div>
                </div>
                <StatusBadge status={status} />
              </div>

              {note ? <div className="tk-quote">{note}</div> : <div className="tk-muted">No note from the member.</div>}

              {active !== "exemptions" && <Files scope={active} id={row.id} />}

              {status === "pending" ? (
                <ReviewActions busy={q.busyId === row.id} onReview={(s, n) => q.review(row.id, s, n)} />
              ) : (
                (row as WeeklyProgressRow).review_note && (
                  <div className="tk-muted">Your note: {(row as WeeklyProgressRow).review_note}</div>
                )
              )}
            </article>
          );
        })}
      </div>
    </TrackerTheme>
  );
}

function describe(
  scope: QueueScope,
  row: WeeklyProgressRow | DailySubmissionRow | ExemptionRow,
  habits: { key: string; title: string }[],
) {
  if (scope === "weekly") return `Week ${(row as WeeklyProgressRow).week}`;
  if (scope === "exemptions") {
    const r = row as ExemptionRow;
    return r.from_day === r.to_day ? `Day ${r.from_day}` : `Days ${r.from_day}–${r.to_day}`;
  }
  const daily = row as DailySubmissionRow;
  const habit = daily.habit_key ? habits.find((h) => h.key === daily.habit_key)?.title ?? daily.habit_key : "Whole day";
  return `Day ${daily.day_no} · ${habit}`;
}

function Files({ scope, id }: { scope: "weekly" | "daily"; id: string }) {
  const f = useSubmissionFiles(scope, id);
  if (!f.data?.length) return null;
  return (
    <div className="tk-files tk-files-lg">
      {f.data.map((file) => (
        <a key={file.id} className="tk-file" href={file.url} target="_blank" rel="noreferrer" title={file.name}>
          {file.content_type.startsWith("image/") ? <img src={file.url} alt="" /> : file.content_type.startsWith("video/") ? <video src={file.url} muted /> : <span>{file.name}</span>}
        </a>
      ))}
    </div>
  );
}

function ReviewActions({ busy, onReview }: { busy: boolean; onReview: (s: "approved" | "rejected", note?: string) => Promise<string | null> }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="tk-col" style={{ gap: 8 }}>
      <label className="tk-col" style={{ gap: 4 }}>
        <span className="tk-h3">Note for the member</span>
        <input className="tk-input" placeholder="Required if you send this back" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {err && <div className="tk-error">{err}</div>}
      <div className="tk-row">
        <Button
          variant="primary"
          size="sm"
          disabled={busy}
          onClick={async () => setErr(await onReview("approved", note))}
        >
          {busy ? "Saving…" : "Approve"}
        </Button>
        <Button
          variant="danger"
          size="sm"
          disabled={busy}
          onClick={async () => {
            if (!note.trim()) {
              setErr("Write a note so they know what to fix.");
              return;
            }
            setErr(await onReview("rejected", note));
          }}
        >
          Send back
        </Button>
      </div>
    </div>
  );
}
