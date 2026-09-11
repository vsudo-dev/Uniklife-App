"use client";

import { useState } from "react";
import type { DailySubmissionRow, ExemptionRow, WeeklyProgressRow } from "@uniklife/tracker-core";
import { useReviewQueue, useSubmissionFiles, useTracker, type QueueScope } from "@uniklife/tracker-data";
import { Avatar, Button, Empty, StatusBadge, TrackerTheme } from "@uniklife/tracker-ui-web";

/**
 * Staff queue for weekly proofs, daily proofs and exemption requests. One
 * component, three scopes, one review action — the RPCs check staff on the
 * server, so this only decides what is shown.
 */
export function ReviewQueue({ initialScope = "weekly" }: { initialScope?: QueueScope }) {
  const { isStaff, config } = useTracker();
  const [scope, setScope] = useState<QueueScope>(initialScope);
  const [showAll, setShowAll] = useState(false);
  const q = useReviewQueue(scope, { includeReviewed: showAll });
  const nav = config.ports.nav;

  if (!isStaff) {
    return (
      <TrackerTheme>
        <Empty>Staff only.</Empty>
      </TrackerTheme>
    );
  }

  return (
    <TrackerTheme>
      <div className="tk-between" style={{ marginBottom: 8 }}>
        <div className="tk-tabs" style={{ marginBottom: 0, borderBottom: 0 }} role="tablist">
          {(["weekly", "daily", "exemptions"] as QueueScope[]).map((s) => (
            <button key={s} type="button" role="tab" className="tk-tab" data-on={scope === s} onClick={() => setScope(s)}>
              {s === "weekly" ? "Weekly proofs" : s === "daily" ? "Daily proofs" : "Days off"}
            </button>
          ))}
        </div>
        <label className="tk-row tk-muted">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show reviewed
        </label>
      </div>

      {q.error && <div className="tk-error">{q.error}</div>}
      {!q.loading && q.items.length === 0 && <Empty>Nothing waiting.</Empty>}

      <div className="tk-card" style={{ padding: "0 16px" }}>
        {q.items.map((row) => {
          const p = q.profiles[row.user_id];
          const name = p?.name ?? "Member";
          const status = scope === "exemptions" ? (row as ExemptionRow).status : (row as WeeklyProgressRow | DailySubmissionRow).proof_status;
          return (
            <div key={row.id} className="tk-list-item">
              <Avatar url={p?.avatarUrl} name={name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="tk-between">
                  <div>
                    <strong>
                      <nav.Link route="admin.participant" params={{ id: row.user_id }}>
                        {name}
                      </nav.Link>
                    </strong>
                    <span className="tk-muted" style={{ marginLeft: 8 }}>
                      {scope === "weekly" && `Week ${(row as WeeklyProgressRow).week}`}
                      {scope === "daily" && `Day ${(row as DailySubmissionRow).day_no}${(row as DailySubmissionRow).habit_key ? ` · ${(row as DailySubmissionRow).habit_key}` : ""}`}
                      {scope === "exemptions" && `Days ${(row as ExemptionRow).from_day}–${(row as ExemptionRow).to_day}`}
                    </span>
                  </div>
                  <StatusBadge status={status} />
                </div>
                <div style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>
                  {scope === "exemptions" ? (row as ExemptionRow).reason : scope === "weekly" ? (row as WeeklyProgressRow).proof_note : (row as DailySubmissionRow).note}
                </div>
                {scope !== "exemptions" && <Files scope={scope} id={row.id} />}
                {status === "pending" ? (
                  <ReviewActions busy={q.busyId === row.id} onReview={(s, note) => q.review(row.id, s, note)} />
                ) : (
                  (row as WeeklyProgressRow).review_note && <div className="tk-muted" style={{ marginTop: 6 }}>Note: {(row as WeeklyProgressRow).review_note}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </TrackerTheme>
  );
}

function Files({ scope, id }: { scope: "weekly" | "daily"; id: string }) {
  const f = useSubmissionFiles(scope, id);
  if (!f.data?.length) return null;
  return (
    <div className="tk-files" style={{ marginTop: 8 }}>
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
    <div className="tk-col" style={{ marginTop: 8 }}>
      <input className="tk-input" placeholder="Note for the member (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <div className="tk-error">{err}</div>}
      <div className="tk-row">
        <Button variant="primary" size="sm" disabled={busy} onClick={async () => setErr(await onReview("approved", note))}>
          Approve
        </Button>
        <Button variant="danger" size="sm" disabled={busy} onClick={async () => setErr(await onReview("rejected", note))}>
          Reject
        </Button>
      </div>
    </div>
  );
}
