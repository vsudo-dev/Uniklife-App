/**
 * @uniklife/tracker-core — contracts.
 *
 * This file is the whole integration surface between the tracker module and a
 * host application. Nothing in here imports React, a database client, a router
 * or a UI library. A host supplies one `TrackerConfig`; every other package in
 * the module reads from it and nothing else.
 */

import type { ComponentType, ReactNode } from "react";

/* ------------------------------------------------------------------ roles */

/** The module knows three roles. The host maps its own onto them. */
export type TrackerRole = "member" | "staff" | "admin";

/* ---------------------------------------------------------------- program */

export type PhaseDef = {
  key: string;
  title: string;
  /** 1-based inclusive week range. */
  fromWeek: number;
  toWeek: number;
  color?: string;
};

export type StageDef = {
  key: string;
  title: string;
  /** Points needed to reach this stage. */
  minPoints: number;
};

export type MilestoneDef = {
  key: string;
  title: string;
  description?: string;
  /** Which counter unlocks it and at what value. */
  metric: "habit_days" | "weeks_approved" | "points" | "streak";
  threshold: number;
};

export type WeekTask = {
  key: string;
  title: string;
  description?: string;
  /** Whether finishing this task is what the weekly proof is about. */
  proof?: boolean;
};

export type WeekDef = {
  week: number;
  title: string;
  /** "build" weeks award points; "reflect" weeks are unscored. */
  mode: "build" | "reflect";
  summary?: string;
  tasks: WeekTask[];
};

export type ProgramConfig = {
  key: string;
  title: string;
  weeks: number;
  scoringWeeks: number;
  habitDays: number;
  points: { weeklyProof: number; habitTask: number };
  phases: PhaseDef[];
  stages: StageDef[];
  milestones: MilestoneDef[];
  weekPlan: WeekDef[];
  /**
   * Where day 1 comes from.
   *  - enrollment: the member's own tracker.enrollments.start_date
   *  - fixed_date: program_settings.start_date, the same for everyone
   */
  dayZero: "enrollment" | "fixed_date";
  /** Sick / travel days a member may request per calendar month. */
  exemptionsPerMonth: number;
  /** Default daily targets. */
  targets: { steps: number; waterGlasses: number };
};

/* ----------------------------------------------------------------- habits */

export type HabitCategory = "body" | "mind" | "business";

export type HabitDef = {
  key: string;
  title: string;
  category: HabitCategory;
  /** Icon name resolved by the UI package. Core never touches icon libraries. */
  icon: string;
  description?: string;
  /**
   * How the habit is completed.
   *  - check:   the member ticks it
   *  - steps:   auto-complete when daily_steps.count >= target
   *  - water:   auto-complete when daily_water.glasses >= target
   *  - workout: complete when a workout_logs row exists for the day
   */
  completion: "check" | "steps" | "water" | "workout";
  /**
   * For check habits that are really a counter (read 10 pages). The count
   * lives in `habit_logs.note` as a decimal string; the habit is done once
   * the number reaches this target. Absent = a plain tick.
   */
  countTarget?: number;
  /** A photo or note may be attached but is not required. */
  optionalProof?: boolean;
  /** Days of the week (0 = Sunday) the habit applies to. Absent = every day. */
  days?: number[];
};

/* ------------------------------------------------------------------- rows */

export type ProofStatus = "pending" | "approved" | "rejected";

export type HabitLogRow = {
  id: string;
  user_id: string;
  day_no: number;
  habit_key: string;
  done: boolean;
  note: string | null;
  logged_at: string;
};

export type DailyStepsRow = { user_id: string; day_no: number; count: number; goal: number; updated_at: string };
export type DailyWaterRow = { user_id: string; day_no: number; glasses: number; goal: number; updated_at: string };
export type WaterEventRow = { id: string; user_id: string; day_no: number; glasses: number; logged_at: string };
export type WorkoutLogRow = {
  id: string;
  user_id: string;
  day_no: number;
  kind: string;
  minutes: number | null;
  note: string | null;
  logged_at: string;
};

export type ExemptionStatus = "pending" | "approved" | "rejected";
export type ExemptionRow = {
  id: string;
  user_id: string;
  from_day: number;
  to_day: number;
  reason: string;
  status: ExemptionStatus;
  reviewer_id: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
};

export type WeeklyProgressRow = {
  id: string;
  user_id: string;
  week: number;
  task_done: boolean;
  proof_note: string | null;
  proof_status: ProofStatus | null;
  submitted_at: string | null;
  reviewer_id: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  points: number;
  updated_at: string;
};

export type DailySubmissionRow = {
  id: string;
  user_id: string;
  day_no: number;
  habit_key: string | null;
  note: string | null;
  proof_status: ProofStatus;
  submitted_at: string;
  reviewer_id: string | null;
  reviewed_at: string | null;
  review_note: string | null;
};

export type SubmissionScope = "weekly" | "daily";
export type SubmissionFileRow = {
  id: string;
  user_id: string;
  scope: SubmissionScope;
  submission_id: string;
  url: string;
  name: string;
  content_type: string;
  bytes: number;
  created_at: string;
};

export type EnrollmentRow = {
  user_id: string;
  program_key: string;
  start_date: string; // YYYY-MM-DD
  created_at: string;
};

export type ProgramWeekRow = {
  program_key: string;
  week: number;
  title: string;
  mode: "build" | "reflect";
  summary: string | null;
  tasks: WeekTask[];
};

export type ProgramSettingsRow = {
  program_key: string;
  title: string;
  weeks: number;
  scoring_weeks: number;
  habit_days: number;
  points_weekly: number;
  points_habit: number;
  start_date: string | null;
  exemptions_per_month: number;
  steps_target: number;
  water_target: number;
  updated_at: string;
};

/* ------------------------------------------------------------------ ports */

export type TrackerTable =
  | "habit_logs"
  | "daily_steps"
  | "daily_water"
  | "water_events"
  | "workout_logs"
  | "habit_exemptions"
  | "weekly_progress"
  | "daily_submissions"
  | "submission_files"
  | "program_weeks"
  | "program_settings"
  | "enrollments";

export type TrackerRpc =
  | "enroll"
  | "submit_weekly"
  | "submit_daily"
  | "review_weekly"
  | "review_daily"
  | "review_exemption"
  | "log_water"
  | "my_summary"
  | "leaderboard";

/** One row of the tracker leaderboard: aggregates only, never proof text. */
export type LeaderboardRow = {
  user_id: string;
  /** Reviewed weekly points. */
  points: number;
  weeks_approved: number;
  /** Done habit logs, including today. */
  habit_done: number;
  /** points + habit_done × the program's points_habit. */
  score: number;
};

export type QueryFilter =
  | { op: "eq"; col: string; value: unknown }
  | { op: "in"; col: string; value: unknown[] }
  | { op: "gte"; col: string; value: unknown }
  | { op: "lte"; col: string; value: unknown }
  | { op: "is"; col: string; value: null | boolean };

export type Query = {
  filters?: QueryFilter[];
  order?: { col: string; ascending?: boolean };
  limit?: number;
};

export type DbPort = {
  select<T>(table: TrackerTable, q?: Query): Promise<T[]>;
  upsert<T>(table: TrackerTable, rows: Partial<T>[], onConflict?: string): Promise<T[]>;
  update<T>(table: TrackerTable, patch: Partial<T>, q: Query): Promise<void>;
  insert<T>(table: TrackerTable, rows: Partial<T>[]): Promise<T[]>;
  remove(table: TrackerTable, q: Query): Promise<void>;
  rpc<T>(fn: TrackerRpc, args: Record<string, unknown>): Promise<T>;
  /** Fires on any change to rows matching the filter. Returns an unsubscribe. */
  subscribe(table: TrackerTable, filter: { col: string; value: string } | null, cb: () => void): () => void;
};

export type AuthPort = {
  userId(): string | null;
  roles(): TrackerRole[];
  /** Resolve roles for the current user (may hit the network once). */
  refreshRoles(): Promise<TrackerRole[]>;
  onChange(cb: () => void): () => void;
};

export type UploadFile = File | Blob | { uri: string; type: string; name: string };

export type StoragePort = {
  upload(input: { scope: string; file: UploadFile; name?: string; contentType?: string }): Promise<{
    url: string;
    name: string;
    contentType: string;
    bytes: number;
  }>;
  /** A URL a browser or image view can load right now. */
  resolveUrl(url: string, ttlSeconds?: number): Promise<string>;
  remove(url: string): Promise<void>;
};

export type TrackerRoute =
  | "habits"
  | "progress"
  | "submit"
  | "admin.reviews"
  | "admin.exemptions"
  | "admin.participant"
  | "admin.program";

export type NavPort = {
  href(route: TrackerRoute, params?: Record<string, string>): string;
  navigate(route: TrackerRoute, params?: Record<string, string>): void;
  back(): void;
  Link: ComponentType<{ route: TrackerRoute; params?: Record<string, string>; children: ReactNode; className?: string }>;
};

export type ProfileSummary = { id: string; name: string; avatarUrl: string | null; handle: string | null };

export type ProfilePort = {
  get(userId: string): Promise<ProfileSummary | null>;
  getMany(userIds: string[]): Promise<Record<string, ProfileSummary>>;
};

export type WeekResource = { key: string; title: string; kind: "video" | "download" | "link"; url: string };
export type ResourcesPort = { forWeek(week: number): Promise<WeekResource[]> };

export type NotifyPort = { toast(message: string, kind?: "info" | "success" | "error"): void };
export type AnalyticsPort = { track(event: string, props?: Record<string, unknown>): void };

export type PedometerPermission = { granted: boolean; canAsk: boolean };

/**
 * Optional. The host wires this on native so the walk habit can read the
 * phone's step counter. Web leaves it unset and the member types the number.
 * The number reported by `watch` is today's running total, not a session delta.
 */
export type PedometerPort = {
  isAvailable(): Promise<boolean>;
  getPermission(): Promise<PedometerPermission>;
  requestPermission(): Promise<PedometerPermission>;
  getTodaySteps(): Promise<number | null>;
  watch(cb: (steps: number) => void): () => void;
};

/* ------------------------------------------------------------------ theme */

export type ThemeTokens = {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  success: string;
  warning: string;
  danger: string;
  radius: number;
  font?: string;
};

/* ----------------------------------------------------------------- config */

export type TrackerFeatures = {
  exemptions: boolean;
  pedometer: boolean;
  water: boolean;
  weeklyProof: boolean;
  dailyProof: boolean;
  points: boolean;
  leaderboard: boolean;
};

export type TrackerConfig = {
  program: ProgramConfig;
  habits: HabitDef[];
  ports: {
    auth: AuthPort;
    db: DbPort;
    storage: StoragePort;
    nav: NavPort;
    profiles: ProfilePort;
    resources?: ResourcesPort;
    notify?: NotifyPort;
    analytics?: AnalyticsPort;
    pedometer?: PedometerPort;
  };
  features: TrackerFeatures;
  theme: ThemeTokens;
};
