"use client";

import { useEffect, useState } from "react";
import { phaseOfWeek, stageForPoints, type WeekResource } from "@uniklife/tracker-core";
import { useSubmissionFiles, useTrackerConfig, useWeeklyProgress } from "@uniklife/tracker-data";
import { TrackerTheme } from "./theme";
import { Button, Empty, Ring, ScreenHeader, Section, StatusBadge } from "./primitives";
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

  const itemPhase = item ? phaseOfWeek(wp.enrollment.program, item.week) : null;

  return (
    <div className="tk-col" style={{ gap: 12 }}>
      <ScreenHeader
        eyebrow="Coached program"
        title={item?.def?.title ? `Week ${week} · ${item.def.title}` : `Week ${week}`}
        sub={`${itemPhase?.title ?? ""}${itemPhase ? " · " : ""}${item?.def?.mode === "reflect" ? "Reflection week" : "Build week"}`}
      />

      <div className="tk-card">
        <div className="tk-hero">
          <Ring ratio={wp.summary.ratio} label={`${wp.summary.approved}/${wp.enrollment.program.scoringWeeks}`} />
          <div className="tk-hero-copy">
            <h2 className="tk-h2">Week {wp.enrollment.week}</h2>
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
      </div>

      {wp.enrollment.program.phases.map((p) => {
        const phaseWeeks = wp.weeks.filter((w) => w.week >= p.fromWeek && w.week <= p.toWeek);
        if (phaseWeeks.length === 0) return null;
        const approved = phaseWeeks.filter((w) => w.state === "approved").length;
        return (
          <div key={p.key}>
            <Section title={p.title} count={`${approved}/${phaseWeeks.length} · weeks ${p.fromWeek}–${p.toWeek}`} />
            <div className="tk-timeline" style={{ marginTop: 12 }}>
              {phaseWeeks.map((w) => (
                <button
                  key={w.week}
                  type="button"
                  className="tk-trow"
                  data-state={w.state}
                  data-active={w.week === week}
                  disabled={w.state === "locked"}
                  title={w.def?.title ?? `Week ${w.week}`}
                  onClick={() => setSelected(w.week)}
                >
                  <span className="tk-tnode" data-state={w.state}>{w.week}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {w.def?.title ?? `Week ${w.week}`}
                    </span>
                    <span className="tk-muted">
                      {w.def?.mode === "reflect" ? "Reflection" : "Build"}
                      {features.points && w.points > 0 ? ` · ${w.row?.points ? `+${w.row.points}` : `${w.points} pts`}` : ""}
                    </span>
                  </span>
                  <StatusBadge status={w.state} />
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {item && (
        <div className="tk-card">
          <div className="tk-between">
            <h2 className="tk-h2">
              Week {item.week}: {item.def?.title}
            </h2>
            <StatusBadge status={item.state} />
          </div>
          <div className="tk-muted">
            {itemPhase?.title} · {item.def?.mode === "reflect" ? "Reflection week" : "Build week"}
          </div>
          {item.def?.summary && <p style={{ margin: "8px 0 0", fontSize: 14 }}>{item.def.summary}</p>}
          <div className="tk-col" style={{ margin: "12px 0", gap: 10 }}>
            {(item.def?.tasks ?? []).map((t) => (
              <div key={t.key} className="tk-task">
                <span className="tk-task-dot">✓</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 500 }}>{t.title}</div>
                  {t.description ? <div className="tk-muted">{t.description}</div> : null}
                </div>
                {t.proof ? <span className="tk-muted">proof</span> : null}
              </div>
            ))}
          </div>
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
            <div className="tk-callout" style={{ marginBottom: 12 }}>
              <h3 className="tk-h3">Coach note</h3>
              <div style={{ fontSize: 14 }}>{item.row.review_note}</div>
            </div>
          )}
          {item.row?.proof_note && <div className="tk-muted" style={{ marginBottom: 8 }}>Your note: {item.row.proof_note}</div>}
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
