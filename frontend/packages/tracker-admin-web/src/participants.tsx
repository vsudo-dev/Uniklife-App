"use client";

import { useMemo, useState } from "react";
import { currentWeek, dateOfDay, groupHabits, isoDate, todayDayNo } from "@uniklife/tracker-core";
import { useHabitDay, useHabitGrid, useParticipants, useProfile, useTracker, useWeeklyProgress } from "@uniklife/tracker-data";
import { Avatar, Button, Empty, HabitGrid, HabitIcon, StatusBadge, TrackerTheme, WeekFiles, Check } from "@uniklife/tracker-ui-web";

/** Everyone enrolled, newest first. */
export function ParticipantsList() {
  const { isStaff, config } = useTracker();
  const { rows, profiles, loading, error } = useParticipants();
  const nav = config.ports.nav;
  const [query, setQuery] = useState("");
  const today = isoDate(new Date());
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => (profiles[r.user_id]?.name ?? "member").toLowerCase().includes(q));
  }, [rows, profiles, query]);

  if (!isStaff) return <TrackerTheme><Empty>You need the tracker review permission to see members.</Empty></TrackerTheme>;
  return (
    <TrackerTheme>
      <header className="tk-pagehead">
        <h2 className="tk-h2">Members</h2>
        <p className="tk-muted">
          {loading ? "Loading…" : `${rows.length} started. Open someone to see their days and the weeks they have sent.`}
        </p>
      </header>
      <input
        className="tk-input tk-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search by name"
        aria-label="Search members"
      />
      {error && <div className="tk-error">{error}</div>}
      {!loading && shown.length === 0 && <Empty>{rows.length === 0 ? "No one has started yet." : "No member matches that name."}</Empty>}
      <div className="tk-card" style={{ padding: "0 16px" }}>
        {shown.map((r) => {
          const p = profiles[r.user_id];
          const day = todayDayNo(config.program, r.start_date, today);
          const week = currentWeek(config.program, r.start_date, today);
          return (
            <div key={r.user_id} className="tk-list-item" style={{ alignItems: "center" }}>
              <Avatar url={p?.avatarUrl} name={p?.name ?? "Member"} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>
                  <nav.Link route="admin.participant" params={{ id: r.user_id }}>
                    {p?.name ?? "Member"}
                  </nav.Link>
                </strong>
                <div className="tk-muted">Day {day} · week {week} · started {r.start_date}</div>
              </div>
            </div>
          );
        })}
      </div>
    </TrackerTheme>
  );
}

/** Read-only view of one member: grid, streak, weeks, and any day's habits. */
export function ParticipantViewer({ userId }: { userId: string }) {
  const { isStaff, config } = useTracker();
  const { profile } = useProfile(userId);
  const grid = useHabitGrid(userId);
  const wp = useWeeklyProgress(userId);
  const [day, setDay] = useState<number | null>(null);
  const dayNo = day ?? grid.enrollment.todayDay;
  const dayView = useHabitDay(dayNo, userId);
  const groups = groupHabits(config.habits);

  if (!isStaff) return <TrackerTheme><Empty>Staff only.</Empty></TrackerTheme>;
  if (grid.loading && !grid.enrollment.enrolled) return <TrackerTheme><Empty>Loading…</Empty></TrackerTheme>;
  if (!grid.enrollment.enrolled) return <TrackerTheme><Empty>Not enrolled.</Empty></TrackerTheme>;

  return (
    <TrackerTheme>
      <div className="tk-col" style={{ gap: 12 }}>
        <div className="tk-card tk-row" style={{ gap: 16 }}>
          <Avatar url={profile?.avatarUrl} name={profile?.name ?? "Member"} />
          <div style={{ flex: 1 }}>
            <h1 className="tk-h1">{profile?.name ?? "Member"}</h1>
            <div className="tk-muted">
              Started {grid.enrollment.startDate} · day {grid.enrollment.todayDay} · week {grid.enrollment.week}
            </div>
          </div>
          <div className="tk-row" style={{ gap: 20 }}>
            <div>
              <div className="tk-h3">Streak</div>
              <strong>{grid.streak.current}d</strong>
            </div>
            <div>
              <div className="tk-h3">Complete</div>
              <strong>
                {grid.streak.completeDays}/{grid.enrollment.program.habitDays}
              </strong>
            </div>
            <div>
              <div className="tk-h3">Approved</div>
              <strong>
                {wp.summary.approved}/{grid.enrollment.program.scoringWeeks}
              </strong>
            </div>
          </div>
        </div>

        <div className="tk-card">
          <h2 className="tk-h2" style={{ marginBottom: 10 }}>Habit days</h2>
          <HabitGrid statuses={grid.statuses} today={grid.enrollment.todayDay} onPick={setDay} />
        </div>

        <div className="tk-card">
          <div className="tk-between">
            <h2 className="tk-h2">
              Day {dayNo}
              {grid.enrollment.startDate ? ` · ${dateOfDay(grid.enrollment.startDate, dayNo)}` : ""}
            </h2>
            {day != null && (
              <Button size="sm" onClick={() => setDay(null)}>
                Today
              </Button>
            )}
          </div>
          {groups.map((g) => (
            <div key={g.key} style={{ marginTop: 8 }}>
              <h3 className="tk-h3">{g.title}</h3>
              {dayView.items
                .filter((i) => i.habit.category === g.key)
                .map((i) => (
                  <div key={i.habit.key} className="tk-habit">
                    <span className="tk-check" data-on={i.done} data-auto="true">
                      {i.done && <Check size={16} />}
                    </span>
                    <HabitIcon name={i.habit.icon} />
                    <span style={{ flex: 1 }}>{i.habit.title}</span>
                    {i.note && <span className="tk-muted">{i.note}</span>}
                  </div>
                ))}
            </div>
          ))}
        </div>

        <div className="tk-card" style={{ padding: "0 16px" }}>
          {wp.weeks
            .filter((w) => w.row)
            .map((w) => (
              <div key={w.week} className="tk-list-item" style={{ flexDirection: "column", gap: 4 }}>
                <div className="tk-between">
                  <strong>
                    Week {w.week}: {w.def?.title}
                  </strong>
                  <StatusBadge status={w.state} />
                </div>
                {w.row?.proof_note && <div>{w.row.proof_note}</div>}
                {w.row?.review_note && <div className="tk-muted">Note: {w.row.review_note}</div>}
                <WeekFiles id={w.row?.id ?? null} />
              </div>
            ))}
          {wp.weeks.every((w) => !w.row) && <Empty>No weekly submissions yet.</Empty>}
        </div>
      </div>
    </TrackerTheme>
  );
}
