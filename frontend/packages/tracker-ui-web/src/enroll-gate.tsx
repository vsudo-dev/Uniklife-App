"use client";

import { useState, type ReactNode } from "react";
import { useEnrollment } from "@uniklife/tracker-data";
import { Button, Empty } from "./primitives";

/** Shows the start card until the member is enrolled, then the children. */
export function EnrollGate({ children }: { children: ReactNode }) {
  const en = useEnrollment();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (en.loading) return <Empty>Loading…</Empty>;
  if (en.error) return <div className="tk-card tk-error">{en.error}</div>;
  if (en.enrolled) return <>{children}</>;

  return (
    <div className="tk-card" style={{ textAlign: "center", padding: 32 }}>
      <h1 className="tk-h1">{en.program.title}</h1>
      <p className="tk-muted" style={{ maxWidth: 420, margin: "8px auto 20px" }}>
        {en.program.habitDays} days of daily habits and {en.program.weeks} weeks of build tasks, reviewed by your coach.
        Day 1 is {en.program.dayZero === "fixed_date" ? "the program start date" : "today"}.
      </p>
      {err && <div className="tk-error" style={{ marginBottom: 12 }}>{err}</div>}
      <Button
        variant="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await en.enroll();
          } catch (e) {
            setErr(e instanceof Error ? e.message : "Could not start");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Starting…" : "Start the program"}
      </Button>
    </div>
  );
}
