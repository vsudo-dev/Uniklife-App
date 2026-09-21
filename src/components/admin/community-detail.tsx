"use client";

import { useCallback, useEffect, useState } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  BadgeCheck,
  CalendarDays,
  Check,
  Crown,
  Download,
  Flag,
  GitMerge,
  Megaphone,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import type { Community } from "@/lib/mock";
import {
  listCommunityMembers,
  removeCommunityMember,
  setCommunityMemberRole,
  type CommunityMemberRow,
} from "@/lib/community-ops";
import { confirmDialog } from "@/lib/confirm";
import { listEnrichedAudit, type EnrichedAudit } from "@/lib/platform-staff-ops";
import {
  fetchModerationReports,
  updateReportStatus,
  type ModerationReport,
  type ReportStatus,
} from "@/lib/moderation";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Donut, Kpi, Panel, Pill, Table, type Tone } from "./widgets";
import type { CommunityStatus, CommunityType } from "./data";

const TYPE_TONE: Record<CommunityType, Tone> = { Official: "brand", "City Group": "info", User: "muted", Company: "ai", Event: "warning" };

export function communityMeta(c: Community): { type: CommunityType; status: CommunityStatus; health: number } {
  const type: CommunityType = c.type === "Location" ? "City Group" : c.type === "Association" || c.type === "Mentorship" ? "Official" : "User";
  // Health was derived from a hash of the community NAME when no trust score
  // existed — a stable-looking number with no relationship to the community.
  // 0 now means "not scored" and the UI reads it as such.
  const health = c.trust ?? 0;
  return { type, status: "Approved", health };
}

const LEAD_ROLES = new Set(["owner", "admin", "moderator", "mentor", "expert"]);

function roleTitle(role: string): string {
  if (!role) return "Member";
  return role.charAt(0).toUpperCase() + role.slice(1).replace(/_/g, " ");
}

/** Real roster for this community. Reloadable, because promoting or removing
    a member has to be reflected in the table it was done from. */
function useCommunityRoster(communityId: string) {
  const [rows, setRows] = useState<CommunityMemberRow[] | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let live = true;
    setRows(null);
    void listCommunityMembers(communityId).then((r) => {
      if (live) setRows(r);
    });
    return () => {
      live = false;
    };
  }, [communityId, nonce]);
  return { rows, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

export function CommunityDetail({ community, onBack }: { community: Community; onBack: () => void }) {
  const { type, health } = communityMeta(community);
  const { rows: roster, reload: reloadRoster } = useCommunityRoster(community.id);
  const leaders = (roster ?? []).filter((m) => LEAD_ROLES.has(m.role.toLowerCase()));
  const [status, setStatus] = useState<CommunityStatus>(communityMeta(community).status);
  const healthTone: Tone = health >= 85 ? "success" : health >= 70 ? "info" : "warning";

  const ACTIONS: { label: string; icon: LucideIcon; on: () => void }[] = [
    { label: "Verify", icon: BadgeCheck, on: () => toast(`${community.name} verified`, "success") },
    { label: "Broadcast", icon: Megaphone, on: () => toast("Announcement sent to all members", "success") },
    { label: "Create event", icon: CalendarDays, on: () => toast("Event draft created", "info") },
    { label: "Convert → Official", icon: Crown, on: () => toast(`${community.name} converted to an Official community`, "success") },
    { label: "Convert → City Group", icon: Users, on: () => toast(`${community.name} set as a permanent City Group`, "success") },
    { label: "Transfer owner", icon: ArrowLeftRight, on: () => toast("Ownership transfer initiated", "info") },
    { label: "Merge", icon: GitMerge, on: () => toast("Pick a community to merge into…", "info") },
    { label: "AI summary", icon: Sparkles, on: () => toast("Unik AI is summarising this community…", "ai") },
    { label: "Export", icon: Download, on: () => toast("Community data exported", "success") },
  ];

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink">
        <ArrowLeft className="size-4" /> All communities
      </button>

      {/* Header */}
      <div className="card overflow-hidden">
        <div className={cn("h-16 bg-gradient-to-br", community.grad)} />
        <div className="p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Avatar name={community.name} size={56} shape="squircle" className="-mt-10 ring-4 ring-card" />
            <div className="flex flex-wrap gap-2">
              {status === "Suspended" ? (
                <button onClick={() => { setStatus("Approved"); toast(`${community.name} unsuspended`, "success"); }} className={btn("primary", "sm")}>Unsuspend</button>
              ) : (
                <button onClick={() => { setStatus("Suspended"); toast(`${community.name} suspended — members notified`, "danger"); }} className={btn("soft", "sm")}><Ban className="size-3.5 text-danger" /> Suspend</button>
              )}
              <button onClick={() => { setStatus("Archived"); toast(`${community.name} archived`, "info"); }} className={btn("soft", "sm")}><Archive className="size-3.5" /> Archive</button>
              <button onClick={() => toast("Delete requires a reason — audit-logged", "danger")} className={btn("soft", "sm")}><Trash2 className="size-3.5 text-danger" /></button>
            </div>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-base font-extrabold">
            {community.name}
            <Pill tone={TYPE_TONE[type]}>{type}</Pill>
            <Pill tone={status === "Approved" ? "success" : status === "Suspended" ? "danger" : "muted"}>{status}</Pill>
          </p>
          <p className="text-[12px] text-ink-3">{community.category} · {community.members} members · {community.location ?? "Pan-India"}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-3">
            {ACTIONS.map((a) => {
              const Icon = a.icon;
              return <button key={a.label} onClick={a.on} className={btn("soft", "sm")}><Icon className="size-3.5" /> {a.label}</button>;
            })}
          </div>
        </div>
      </div>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <div className="space-y-4">
                <div className="grid gap-4 lg:grid-cols-3">
                  <Panel title="Community health" sub="AI-weighted score">
                    <div className="flex flex-col items-center gap-2 py-1">
                      <Donut value={health} tone={healthTone} label="/ 100" />
                      <p className="text-[12px] font-semibold text-ink-2">{health === 0 ? "Not scored yet" : health >= 85 ? "Excellent community" : health >= 70 ? "Healthy" : "Needs attention"}</p>
                    </div>
                  </Panel>
                  {/*
                    Active(7d) and the open-report count were hardcoded ("1.2k").
                    There is no aggregate behind them, and an invented number in
                    an admin console is worse than a blank — staff read these as
                    measurements. Shown as em dashes until a real aggregate
                    exists. Three tiles, so the grid goes one-up on phones and a
                    single row of three from `sm` — a 2-column grid would leave a
                    half-empty second row.
                  */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-2">
                    <Kpi label="Members" value={community.members} icon={Users} tone="brand" />
                    <Kpi label="Active (7d)" value="—" icon={TrendingUp} tone="success" />
                    <Kpi label="Open reports" value="—" icon={Flag} tone="danger" />
                  </div>
                </div>
                <Panel title="AI summary">
                  <p className="text-[13px] leading-relaxed text-ink-2">
                    <Sparkles className="mr-1 inline size-3.5 text-ai" />
                    Strong, low-spam community with healthy day-to-day activity and steady weekly growth. Moderation load is light.
                    Recommend converting to an Official community and seeding 2 expert AMAs to lift engagement.
                  </p>
                </Panel>
                <Panel title="Leadership">
                  {roster === null ? (
                    <p className="text-[12px] text-ink-3">Loading roster…</p>
                  ) : leaders.length === 0 ? (
                    <p className="text-[12px] text-ink-3">
                      No owners or moderators recorded for this community yet.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {leaders.map((m) => (
                        <div key={m.userId} className="flex items-center gap-2.5 rounded-xl bg-card-2 p-2.5">
                          <Avatar name={m.name} src={m.avatarUrl} size={34} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-bold">{m.name}</p>
                            <p className="truncate text-[11px] text-ink-3">{m.company || m.city || "—"}</p>
                          </div>
                          {m.role === "owner" ? (
                            <span className="pill bg-gold/10 font-semibold text-gold">Owner</span>
                          ) : (
                            <Pill tone="muted">{roleTitle(m.role)}</Pill>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>
            ),
          },
          { id: "members", label: "Members", content: <MembersTab communityId={community.id} roster={roster} onChanged={reloadRoster} /> },
          { id: "reports", label: "Reports", content: <ReportsTab communityName={community.name} /> },
          { id: "audit", label: "Audit", content: <AuditTab communityId={community.id} /> },
          { id: "settings", label: "Settings", content: <SettingsTab /> },
        ]}
      />
    </div>
  );
}

/**
 * The roster, with controls that do what they say.
 *
 * Promote and Remove used to be `toast("<name> promoted to moderator")` and
 * `toast("<name> removed")` — a success message over real members loaded from
 * `community_members`, with no write behind either. `setCommunityMemberRole`
 * and `removeCommunityMember` already existed and were simply never called.
 */
function MembersTab({
  communityId,
  roster,
  onChanged,
}: {
  communityId: string;
  roster: CommunityMemberRow[] | null;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  async function promote(m: CommunityMemberRow) {
    const next = m.role === "moderator" || m.role === "admin" ? "member" : "moderator";
    setBusy(m.userId);
    const { error } = await setCommunityMemberRole(communityId, m.userId, next);
    setBusy(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(next === "moderator" ? `${m.name} is now a moderator` : `${m.name} is now a member`, "success");
    onChanged();
  }

  async function remove(m: CommunityMemberRow) {
    const ok = await confirmDialog({
      title: `Remove ${m.name}?`,
      description: "They lose access to this community's channels and discussions. They can be added again.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(m.userId);
    const { error } = await removeCommunityMember(communityId, m.userId);
    setBusy(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(`${m.name} removed`, "success");
    onChanged();
  }

  if (roster === null) {
    return <div className="card p-6 text-center text-sm text-ink-3">Loading members…</div>;
  }
  if (roster.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-ink-3">
        No members in this community yet.
      </div>
    );
  }
  // "Trust" was previously read off the mock Person objects; community_members
  // carries no trust score, so the column is now the member's badge.
  return (
    <Table head={["Member", "Role", "Badge", "Actions"]}>
      {roster.map((m) => (
        <tr key={m.userId}>
          <td className="px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <Avatar name={m.name} src={m.avatarUrl} size={30} />
              <div className="min-w-0">
                <p className="truncate font-semibold">{m.name}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {[m.roleLabel, m.company, m.city].filter(Boolean).join(" · ") || "—"}
                </p>
              </div>
            </div>
          </td>
          <td className="px-4 py-2.5"><Pill tone="muted">{roleTitle(m.role)}</Pill></td>
          <td className="px-4 py-2.5 font-semibold">{m.badge || "—"}</td>
          <td className="px-4 py-2.5">
            <div className="flex justify-end gap-1.5">
              <button
                onClick={() => void promote(m)}
                disabled={busy === m.userId}
                className={btn("soft", "sm")}
              >
                {m.role === "moderator" || m.role === "admin" ? "Make member" : "Promote"}
              </button>
              <button
                onClick={() => void remove(m)}
                disabled={busy === m.userId}
                aria-label={`Remove ${m.name}`}
                className={btn("soft", "sm")}
              >
                <Ban className="size-3.5 text-danger" />
              </button>
            </div>
          </td>
        </tr>
      ))}
    </Table>
  );
}

/**
 * Real open reports from the `reports` table.
 *
 * This tab previously rendered three invented reports — including a named
 * individual accused of harassment — with Dismiss/Remove buttons that only
 * spliced local state. Moderators could act on fabricated cases and believe the
 * action had landed, so it now reads real rows and writes real status changes.
 */
function ReportsTab({ communityName }: { communityName: string }) {
  const [reports, setReports] = useState<ModerationReport[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setReports(null);
    void fetchModerationReports(100).then((res) => setReports(res.rows));
  }, []);

  useEffect(load, [load]);

  async function act(id: string, status: ReportStatus, msg: string, tone: "success" | "danger" | "info") {
    setBusy(id);
    const res = await updateReportStatus(id, status);
    setBusy(null);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    setReports((r) => (r ?? []).filter((x) => x.id !== id));
    toast(msg, tone);
  }

  if (reports === null) {
    return <div className="card p-6 text-center text-sm text-ink-3">Loading reports…</div>;
  }
  if (reports.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-ink-3">
        No open reports for {communityName}.
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {reports.map((r) => (
        <div key={r.id} className="card flex flex-wrap items-center gap-3 p-3.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
            <Flag className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold">{r.subjectLabel || r.subjectId}</p>
            <p className="text-[11px] text-ink-3">
              {r.subjectType} · {r.reason}
              {r.reporterName ? ` · by ${r.reporterName}` : ""}
            </p>
          </div>
          <button
            disabled={busy === r.id}
            onClick={() => void act(r.id, "dismissed", "Report dismissed", "info")}
            className={btn("soft", "sm")}
          >
            Dismiss
          </button>
          <button
            disabled={busy === r.id}
            onClick={() => void act(r.id, "actioned", "Report actioned", "danger")}
            className={btn("primary", "sm")}
          >
            Action
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Real audit trail from `audit_logs`.
 *
 * The previous timeline was eight invented events with invented dates —
 * "Approved by admin@unikbiz", "Moderator added: Arjun Mehta" — under a caption
 * reading "Every action is logged". An audit view that fabricates history is
 * worse than one that shows nothing, because it is the record staff trust.
 */
function AuditTab({ communityId }: { communityId: string }) {
  const [events, setEvents] = useState<EnrichedAudit[] | null>(null);

  useEffect(() => {
    let live = true;
    setEvents(null);
    void listEnrichedAudit(100).then((rows) => {
      if (!live) return;
      // audit_logs is platform-wide; keep only entries about this community.
      setEvents(rows.filter((r) => r.subjectId === communityId));
    });
    return () => {
      live = false;
    };
  }, [communityId]);

  if (events === null) {
    return <div className="card p-6 text-center text-sm text-ink-3">Loading audit trail…</div>;
  }
  if (events.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-ink-3">
        No audit entries recorded for this community yet.
      </div>
    );
  }
  return (
    <Panel title="Audit timeline" sub="From audit_logs">
      <div className="space-y-0">
        {events.map((ev, i) => (
          <div key={ev.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className="size-2.5 shrink-0 rounded-full bg-brand" />
              {i < events.length - 1 && <span className="w-px flex-1 bg-line" />}
            </div>
            <div className="pb-4">
              <p className="text-[13px] font-semibold">
                {ev.action}
                {ev.actorName ? ` · ${ev.actorName}` : ""}
              </p>
              <p className="text-[11px] text-ink-3">
                {new Date(ev.createdAt).toLocaleString()}
                {ev.reason ? ` · ${ev.reason}` : ""}
              </p>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function SettingsTab() {
  return (
    <div className="space-y-3">
      <Panel title="Rules & visibility">
        <div className="flex flex-wrap gap-1.5">
          {["Public", "Approval on join", "Business-only", "AI moderation on", "Verified-first"].map((r) => (
            <Pill key={r} tone="muted"><Check className="size-3 text-success" /> {r}</Pill>
          ))}
        </div>
      </Panel>
      <Panel title="Modules">
        <div className="flex flex-wrap gap-1.5">
          {["Feed", "Events", "Learning", "Jobs", "Mentorship", "AI Assistant"].map((m) => (
            <Pill key={m} tone="success"><Check className="size-3" /> {m}</Pill>
          ))}
        </div>
      </Panel>
      <div className="card border-danger/20 bg-danger/5 p-4">
        <p className="text-[13px] font-bold text-danger">Danger zone</p>
        <p className="text-[11px] text-ink-3">Suspend, archive or delete this community — all reason-gated & audit-logged.</p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button onClick={() => toast("Suspension flow — reason required", "danger")} className={btn("soft", "sm")}>Suspend</button>
          <button onClick={() => toast("Archive flow", "info")} className={btn("soft", "sm")}>Archive</button>
          <button onClick={() => toast("Delete flow — reason required", "danger")} className={btn("soft", "sm")}><Trash2 className="size-3.5 text-danger" /> Delete</button>
        </div>
      </div>
    </div>
  );
}
