"use client";

import { useState } from "react";
import { dateOfDay } from "@uniklife/tracker-core";
import { useExemptions } from "@uniklife/tracker-data";
import { Button, StatusBadge } from "./primitives";

/** Ask for sick or travel days, and see what was asked before. */
export function ExemptionCard() {
  const { rows, request, withdraw, enrollment } = useExemptions();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(enrollment.todayDay);
  const [to, setTo] = useState(enrollment.todayDay);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = enrollment.startDate;

  return (
    <div className="tk-card">
      <div className="tk-between">
        <div>
          <h2 className="tk-h2">Days off</h2>
          <div className="tk-muted">Sick or travelling? Ask for the days and your streak will skip them.</div>
        </div>
        <Button size="sm" onClick={() => setOpen((o) => !o)}>
          {open ? "Cancel" : "Request"}
        </Button>
      </div>

      {open && (
        <form
          className="tk-col"
          style={{ marginTop: 12 }}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const err = await request({ fromDay: from, toDay: to, reason });
            setBusy(false);
            setError(err);
            if (!err) {
              setOpen(false);
              setReason("");
            }
          }}
        >
          <div className="tk-row">
            <label className="tk-col" style={{ flex: 1 }}>
              <span className="tk-muted">From day</span>
              <input className="tk-input" type="number" min={1} max={enrollment.program.habitDays} value={from} onChange={(e) => setFrom(Number(e.target.value))} />
              {start && <span className="tk-muted">{dateOfDay(start, from)}</span>}
            </label>
            <label className="tk-col" style={{ flex: 1 }}>
              <span className="tk-muted">To day</span>
              <input className="tk-input" type="number" min={from} max={enrollment.program.habitDays} value={to} onChange={(e) => setTo(Number(e.target.value))} />
              {start && <span className="tk-muted">{dateOfDay(start, to)}</span>}
            </label>
          </div>
          <input className="tk-input" placeholder="Reason (sick, travel, family…)" value={reason} onChange={(e) => setReason(e.target.value)} />
          {error && <div className="tk-error">{error}</div>}
          <div className="tk-row" style={{ justifyContent: "flex-end" }}>
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? "Sending…" : "Send request"}
            </Button>
          </div>
        </form>
      )}

      {rows.length > 0 && (
        <div style={{ marginTop: 12 }}>
          {rows.map((r) => (
            <div key={r.id} className="tk-list-item" style={{ alignItems: "center" }}>
              <div style={{ flex: 1 }}>
                <div>
                  Day {r.from_day}
                  {r.to_day !== r.from_day ? ` – ${r.to_day}` : ""} · {r.reason}
                </div>
                {r.review_note && <div className="tk-muted">{r.review_note}</div>}
              </div>
              <StatusBadge status={r.status} />
              {r.status === "pending" && (
                <Button size="sm" onClick={() => withdraw(r.id)}>
                  Withdraw
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
