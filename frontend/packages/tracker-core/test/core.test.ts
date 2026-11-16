import { describe, expect, it } from "vitest";
import {
  VKM_PRESET,
  VKM_HABITS,
  applyProgramSettings,
  countFromNote,
  dayNo,
  dateOfDay,
  todayDayNo,
  currentWeek,
  weekOfDay,
  weekDayRange,
  monthKeyOfDay,
  gridStatuses,
  streaks,
  exemptDays,
  canTransition,
  pointsForWeek,
  progressSummary,
  stageForPoints,
  phaseOfWeek,
  validateExemption,
  validateSubmission,
  type ExemptionRow,
  type HabitLogRow,
  type WeeklyProgressRow,
} from "../src";

const START = "2026-09-01";

describe("day math", () => {
  it("day 1 is the start date", () => {
    expect(dayNo(START, START)).toBe(1);
    expect(dateOfDay(START, 1)).toBe(START);
  });
  it("counts calendar days across month end", () => {
    expect(dayNo(START, "2026-10-01")).toBe(31);
    expect(dateOfDay(START, 31)).toBe("2026-10-01");
  });
  it("clamps today's day to the program", () => {
    expect(todayDayNo(VKM_PRESET, START, "2026-08-20")).toBe(1);
    expect(todayDayNo(VKM_PRESET, START, "2027-01-01")).toBe(90);
  });
  it("weeks are seven days, 1-based", () => {
    expect(weekOfDay(1)).toBe(1);
    expect(weekOfDay(7)).toBe(1);
    expect(weekOfDay(8)).toBe(2);
    expect(weekDayRange(3)).toEqual({ from: 15, to: 21 });
  });
  it("current week clamps to program length", () => {
    expect(currentWeek(VKM_PRESET, START, "2026-09-01")).toBe(1);
    expect(currentWeek(VKM_PRESET, START, "2026-09-08")).toBe(2);
    expect(currentWeek(VKM_PRESET, START, "2027-06-01")).toBe(16);
  });
  it("month key follows the calendar", () => {
    expect(monthKeyOfDay(START, 30)).toBe("2026-09");
    expect(monthKeyOfDay(START, 31)).toBe("2026-10");
  });
});

function log(day: number, habit: string, done = true): HabitLogRow {
  return { id: `${day}-${habit}`, user_id: "u", day_no: day, habit_key: habit, done, note: null, logged_at: "" };
}

/** Every check-type habit plus the auto ones for a day. */
function fullDay(day: number) {
  const logs = VKM_HABITS.filter((h) => h.completion === "check").map((h) => log(day, h.key));
  return {
    logs,
    steps: [{ user_id: "u", day_no: day, count: 9000, goal: 8000, updated_at: "" }],
    water: [{ user_id: "u", day_no: day, glasses: 8, goal: 8, updated_at: "" }],
    workouts: [{ id: `w${day}`, user_id: "u", day_no: day, kind: "walk", minutes: 30, note: null, logged_at: "" }],
  };
}

function merge(...days: ReturnType<typeof fullDay>[]) {
  return {
    logs: days.flatMap((d) => d.logs),
    steps: days.flatMap((d) => d.steps),
    water: days.flatMap((d) => d.water),
    workouts: days.flatMap((d) => d.workouts),
  };
}

describe("completion and streaks", () => {
  it("a day is complete only when every applicable habit is done", () => {
    const inputs = merge(fullDay(1));
    const s = gridStatuses(VKM_PRESET, VKM_HABITS, START, inputs);
    expect(s[0].complete).toBe(true);
    expect(s[0].done).toBe(VKM_HABITS.length);
    expect(s[1].complete).toBe(false);
  });
  it("steps below goal leave the day incomplete", () => {
    const d = fullDay(1);
    d.steps[0].count = 100;
    const s = gridStatuses(VKM_PRESET, VKM_HABITS, START, merge(d));
    expect(s[0].complete).toBe(false);
    expect(s[0].done).toBe(VKM_HABITS.length - 1);
  });
  it("streak counts consecutive complete days and today does not break it", () => {
    const inputs = merge(fullDay(1), fullDay(2), fullDay(3));
    const s = gridStatuses(VKM_PRESET, VKM_HABITS, START, inputs);
    expect(streaks(s, 3)).toEqual({ current: 3, longest: 3, completeDays: 3 });
    expect(streaks(s, 4).current).toBe(3); // day 4 still open
    expect(streaks(s, 5).current).toBe(0); // day 4 missed
    expect(streaks(s, 5).longest).toBe(3);
  });
  it("approved exemption days are skipped, pending ones are not", () => {
    const ex = (status: ExemptionRow["status"]): ExemptionRow => ({
      id: "e",
      user_id: "u",
      from_day: 3,
      to_day: 4,
      reason: "sick",
      status,
      reviewer_id: null,
      reviewed_at: null,
      review_note: null,
      created_at: "",
    });
    const base = merge(fullDay(1), fullDay(2), fullDay(5));
    const approved = gridStatuses(VKM_PRESET, VKM_HABITS, START, { ...base, exemptions: [ex("approved")] });
    expect(streaks(approved, 5).current).toBe(3);
    const pending = gridStatuses(VKM_PRESET, VKM_HABITS, START, { ...base, exemptions: [ex("pending")] });
    expect(streaks(pending, 5).current).toBe(1);
    expect(exemptDays([ex("approved")])).toEqual(new Set([3, 4]));
  });
});

describe("weekly state machine and points", () => {
  it("submit always reopens, review only from pending", () => {
    expect(canTransition(null, "pending")).toBe(true);
    expect(canTransition("approved", "pending")).toBe(true);
    expect(canTransition("pending", "approved")).toBe(true);
    expect(canTransition("approved", "rejected")).toBe(false);
    expect(canTransition("rejected", "approved")).toBe(false);
  });
  it("points only inside the scoring window and only for build weeks", () => {
    expect(pointsForWeek(VKM_PRESET, 1)).toBe(250);
    expect(pointsForWeek(VKM_PRESET, 8)).toBe(0); // reflect week
    expect(pointsForWeek(VKM_PRESET, 14)).toBe(250);
    expect(pointsForWeek(VKM_PRESET, 15)).toBe(0); // past scoringWeeks
  });
  it("summary ratio is over scoring weeks", () => {
    const rows: WeeklyProgressRow[] = [1, 2, 3, 4, 5, 6, 7].map((w) => ({
      id: `w${w}`,
      user_id: "u",
      week: w,
      task_done: true,
      proof_note: null,
      proof_status: "approved",
      submitted_at: "",
      reviewer_id: "s",
      reviewed_at: "",
      review_note: null,
      points: 250,
      updated_at: "",
    }));
    const s = progressSummary(VKM_PRESET, rows);
    expect(s.approved).toBe(7);
    expect(s.points).toBe(1750);
    expect(s.ratio).toBeCloseTo(0.5);
    expect(stageForPoints(VKM_PRESET, 1750).current?.key).toBe("builder");
    expect(stageForPoints(VKM_PRESET, 1750).next?.key).toBe("leader");
    expect(phaseOfWeek(VKM_PRESET, 9)?.key).toBe("grow");
  });
  it("submission validation", () => {
    expect(validateSubmission({ note: "", files: 0, requireEvidence: true })).toBeTruthy();
    expect(validateSubmission({ note: "did it", files: 0, requireEvidence: true })).toBeNull();
    expect(validateSubmission({ note: "", files: 11, requireEvidence: false })).toBeTruthy();
  });
});

describe("exemption validation", () => {
  const existing: ExemptionRow[] = [
    {
      id: "a",
      user_id: "u",
      from_day: 10,
      to_day: 11,
      reason: "travel",
      status: "approved",
      reviewer_id: null,
      reviewed_at: null,
      review_note: null,
      created_at: "",
    },
  ];
  it("rejects overlap, bad ranges and short reasons", () => {
    expect(validateExemption(VKM_PRESET, START, { fromDay: 11, toDay: 12, reason: "sick day" }, existing).ok).toBe(false);
    expect(validateExemption(VKM_PRESET, START, { fromDay: 5, toDay: 4, reason: "sick day" }, existing).ok).toBe(false);
    expect(validateExemption(VKM_PRESET, START, { fromDay: 5, toDay: 5, reason: "" }, existing).ok).toBe(false);
  });
  it("enforces the monthly allowance", () => {
    // September already has 2 used; asking 2 more exceeds 3.
    expect(validateExemption(VKM_PRESET, START, { fromDay: 20, toDay: 21, reason: "sick day" }, existing).ok).toBe(false);
    expect(validateExemption(VKM_PRESET, START, { fromDay: 20, toDay: 20, reason: "sick day" }, existing).ok).toBe(true);
    // October is untouched.
    expect(validateExemption(VKM_PRESET, START, { fromDay: 31, toDay: 33, reason: "travel" }, existing).ok).toBe(true);
  });
});

describe("program settings overlay", () => {
  it("folds a settings row over the preset", () => {
    const next = applyProgramSettings(VKM_PRESET, {
      program_key: "vkm",
      title: "VKM autumn",
      weeks: 12,
      scoring_weeks: 10,
      habit_days: 60,
      points_weekly: 200,
      points_habit: 5,
      start_date: "2026-10-01",
      exemptions_per_month: 2,
      steps_target: 6000,
      water_target: 6,
      updated_at: "",
    });
    expect(next.title).toBe("VKM autumn");
    expect(next.weeks).toBe(12);
    expect(next.habitDays).toBe(60);
    expect(next.targets.steps).toBe(6000);
    expect(next.dayZero).toBe("fixed_date");
  });
  it("keeps the preset when settings are missing", () => {
    expect(applyProgramSettings(VKM_PRESET, null)).toEqual(VKM_PRESET);
  });
});

describe("counter habits", () => {
  it("reads a page count from the log note", () => {
    expect(countFromNote("7")).toBe(7);
    expect(countFromNote("10 pages")).toBe(10);
    expect(countFromNote("journal text")).toBe(0);
    expect(countFromNote(null)).toBe(0);
  });
  it("ships read as a 10-page counter", () => {
    const read = VKM_HABITS.find((h) => h.key === "read");
    expect(read?.countTarget).toBe(10);
  });
});
