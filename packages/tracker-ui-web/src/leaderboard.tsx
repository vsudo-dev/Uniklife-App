"use client";

import { useEnrollment, useLeaderboard } from "@uniklife/tracker-data";
import { TrackerTheme } from "./theme";
import { Avatar, Button, Empty, Ring, ScreenHeader, Section } from "./primitives";
import { EnrollGate } from "./enroll-gate";

/** Tracker board for the web: your standing, then every member by score. */
export function LeaderboardBoard() {
  return (
    <TrackerTheme>
      <EnrollGate>
        <LeaderboardBody />
      </EnrollGate>
    </TrackerTheme>
  );
}

function LeaderboardBody() {
  const en = useEnrollment();
  const board = useLeaderboard();

  if (en.loading || (board.loading && board.entries.length === 0)) return <Empty>Ranking the cohort…</Empty>;
  if (board.error && board.entries.length === 0) {
    return (
      <div className="tk-card" style={{ textAlign: "center" }}>
        <div className="tk-error">The board couldn't load.</div>
        <div className="tk-row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Button onClick={() => board.refetch()}>Try again</Button>
        </div>
      </div>
    );
  }

  const top = board.entries.length > 0 ? board.entries[0].score : 0;

  return (
    <div className="tk-col" style={{ gap: 12 }}>
      <ScreenHeader
        eyebrow="Tracker board"
        title="Ranks"
        sub={`${board.entries.length} member${board.entries.length === 1 ? "" : "s"} · points + habits`}
      />

      {board.you ? (
        <div className="tk-card">
          <div className="tk-hero">
            <Ring ratio={top ? board.you.score / top : 0} label={`#${board.you.rank}`} />
            <div className="tk-hero-copy">
              <h2 className="tk-h2">You're #{board.you.rank}</h2>
              <div className="tk-muted">
                {board.you.score} pts · {board.you.weeks_approved} weeks · {board.you.habit_done} habits
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="tk-card">
          <h2 className="tk-h2">Climb the board</h2>
          <div className="tk-muted" style={{ marginTop: 4 }}>
            Approved weeks and daily habits move you up. Your first points put you on the list.
          </div>
        </div>
      )}

      <div>
        <Section title="All members" count={`${board.entries.length}`} />
        <div className="tk-card" style={{ marginTop: 12 }}>
          {board.entries.map((e) => (
            <div key={e.user_id} className="tk-list-item" style={{ alignItems: "center", borderColor: e.you ? "var(--tk-primary)" : undefined }}>
              <span className="tk-rank-badge">{e.rank}</span>
              <Avatar url={e.avatarUrl} name={e.name} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500 }}>{e.you ? "You" : e.name}</div>
                <div className="tk-muted">
                  {e.weeks_approved} weeks · {e.habit_done} habits{e.handle ? ` · ${e.handle}` : ""}
                </div>
              </div>
              <div className="tk-rank-score">
                <b>{e.score}</b>
                <span>PTS</span>
              </div>
            </div>
          ))}
          {board.entries.length === 0 ? <div className="tk-muted">No rankings yet. Be the first to score.</div> : null}
        </div>
      </div>

      <div className="tk-muted">Score = approved week points + done habits × the program's habit points.</div>
    </div>
  );
}
