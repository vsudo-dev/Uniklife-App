"use client";

import { useEffect, useState } from "react";
import { phaseOfWeek, stageForPoints, type WeekResource } from "@uniklife/tracker-core";
import { useSubmissionFiles, useTrackerConfig, useWeeklyProgress } from "@uniklife/tracker-data";
import { TrackerTheme } from "./theme";
import { Button, Empty, Ring, StatusBadge } from "./primitives";
import { SubmitSheet } from "./submit-sheet";
import { EnrollGate } from "./enroll-gate";

export function ProgressScreen({ initialWeek }: { initialWeek?: number }) {
  return (
    <TrackerTheme>
      <EnrollGate>
        <ProgressBody initialWeek={initialWeek} />
      </EnrollGate>
    </TrackerTheme>
  );
}

function ProgressBody({ initialWeek }: { initialWeek?: number }) {
  const { features, ports } = useTrackerConfig();
  const wp = useWeeklyProgress();
  const [selected, setSelected] = useState<number | null>(initialWeek ?? null);
  const [submitWeek, setSubmitWeek] = useState<number | null>(null);
  const week = selected ?? wp.enrollment.week;
  const item = wp.weeks.find((w) => w.week === week);
  const stage = stageForPoints(wp.enrollment.program, wp.summary.points);
  const [resources, setResources] = useState<WeekResource[]>([]);

  useEffect(() => {
    let alive = true;
    if (!ports.resources) return;
    ports.resources.forWeek(week).then((r) => alive && setResources(r));
    return () => {
      alive = false;
    };
  }, [ports.resources, week]);

  if (wp.loading && wp.weeks.length === 0) return <Empty>Loading…</Empty>;

  return (
    <div className="tk-col" style={{ gap: 12 }}>
      <div className="tk-card tk-row" style={{ gap: 20 }}>
        <Ring ratio={wp.summary.ratio} label={`${wp.summary.approved}/${wp.enrollment.program.scoringWeeks}`} />
        <div className="tk-col" style={{ flex: 1 }}>
          <h1 className="tk-h1">Week {wp.enrollment.week}</h1>
          <div className="tk-muted">
            {wp.summary.approved} approved · {wp.summary.pending} in review · {wp.summary.rejected} to redo
          </div>
          {features.points && (
            <div className="tk-muted">
              {wp.summary.points} points · {stage.current?.title}
              {stage.next ? ` · ${stage.next.minPoints - wp.summary.points} to ${stage.next.title}` : ""}
            </div>
          )}
        </div>
      </div>

      {wp.enrollment.program.phases.map((p) => (
        <div key={p.key}>
          <h3 className="tk-h3" style={{ color: p.color }}>
            {p.title} · weeks {p.fromWeek}–{p.toWeek}
          </h3>
          <div className="tk-path">
            {wp.weeks
              .filter((w) => w.week >= p.fromWeek && w.week <= p.toWeek)
              .map((w) => (
                <button
                  key={w.week}
                  type="button"
                  className="tk-node"
                  data-state={w.state}
                  data-active={w.week === week}
                  disabled={w.state === "locked"}
                  title={w.def?.title ?? `Week ${w.week}`}
                  onClick={() => setSelected(w.week)}
                >
                  <span>W{w.week}</span>
                </button>
              ))}
          </div>
          <div className="tk-weeks">
            {wp.weeks
              .filter((w) => w.week >= p.fromWeek && w.week <= p.toWeek)
              .map((w) => (
                <button
                  key={w.week}
                  type="button"
                  className="tk-week"
                  data-state={w.state}
                  data-active={w.week === week}
                  disabled={w.state === "locked"}
                  onClick={() => setSelected(w.week)}
                >
                  <div className="tk-between">
                    <strong>Week {w.week}</strong>
                    <StatusBadge status={w.state} />
                  </div>
                  <div>{w.def?.title ?? ""}</div>
                  {features.points && w.points > 0 && <div className="tk-muted">{w.row?.points ? `+${w.row.points}` : `${w.points} pts`}</div>}
                </button>
              ))}
          </div>
        </div>
      ))}

      {item && (
        <div className="tk-card">
          <div className="tk-between">
            <div>
              <div className="tk-muted">
                {phaseOfWeek(wp.enrollment.program, item.week)?.title} · {item.def?.mode === "reflect" ? "Reflection week" : "Build week"}
              </div>
              <h2 className="tk-h2">
                Week {item.week}: {item.def?.title}
              </h2>
            </div>
            <StatusBadge status={item.state} />
          </div>
          {item.def?.summary && <p style={{ margin: "8px 0 0" }}>{item.def.summary}</p>}
          <ul style={{ margin: "12px 0", paddingLeft: 18 }}>
            {(item.def?.tasks ?? []).map((t) => (
              <li key={t.key}>
                <strong>{t.title}</strong>
                {t.description ? ` — ${t.description}` : ""}
                {t.proof ? " (proof)" : ""}
              </li>
            ))}
          </ul>
          {resources.length > 0 && (
            <div className="tk-col" style={{ marginBottom: 12 }}>
              <h3 className="tk-h3">Resources</h3>
              {resources.map((r) => (
                <a key={r.key} href={r.url} target="_blank" rel="noreferrer">
                  {r.title}
                </a>
              ))}
            </div>
          )}
          {item.row?.review_note && (
            <div className="tk-card" style={{ background: "var(--tk-surface-alt)" }}>
              <div className="tk-h3">Coach note</div>
              {item.row.review_note}
            </div>
          )}
          {item.row?.proof_note && <div className="tk-muted" style={{ marginTop: 8 }}>Your note: {item.row.proof_note}</div>}
          <WeekFiles id={item.row?.id ?? null} />
          {features.weeklyProof && item.state !== "locked" && (
            <div className="tk-row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <Button variant="primary" onClick={() => setSubmitWeek(item.week)}>
                {item.state === "open" ? "Submit proof" : item.state === "rejected" ? "Resubmit" : "Submit again"}
              </Button>
            </div>
          )}
        </div>
      )}

      {features.weeklyProof && (
        <SubmitSheet open={submitWeek != null} onClose={() => setSubmitWeek(null)} scope="weekly" week={submitWeek ?? week} day={wp.enrollment.todayDay} />
      )}
    </div>
  );
}

export function WeekFiles({ id }: { id: string | null }) {
  const files = useSubmissionFiles("weekly", id);
  if (!id || !files.data?.length) return null;
  return (
    <div className="tk-files" style={{ marginTop: 8 }}>
      {files.data.map((f) => (
        <a key={f.id} className="tk-file" href={f.url} target="_blank" rel="noreferrer" title={f.name}>
          {f.content_type.startsWith("image/") ? <img src={f.url} alt="" /> : <span>{f.name}</span>}
        </a>
      ))}
    </div>
  );
}
