"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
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
  Store,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { me, people, type Community } from "@/lib/mock";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Donut, Kpi, Panel, Pill, Table, type Tone } from "./widgets";
import type { CommunityStatus, CommunityType } from "./data";

function seed(s: string): number {
  let n = 0;
  for (const c of s) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}

const TYPE_TONE: Record<CommunityType, Tone> = { Official: "brand", "City Group": "info", User: "muted", Company: "ai", Event: "warning" };

export function communityMeta(c: Community): { type: CommunityType; status: CommunityStatus; health: number } {
  const type: CommunityType = c.type === "Location" ? "City Group" : c.type === "Association" || c.type === "Mentorship" ? "Official" : "User";
  const health = c.trust ?? 75 + (seed(c.name) % 22);
  return { type, status: "Approved", health };
}

const ROSTER: { p: (typeof people)[keyof typeof people] | typeof me; role: string }[] = [
  { p: people.priya, role: "Owner" },
  { p: people.arjun, role: "Moderator" },
  { p: people.ananya, role: "Mentor" },
  { p: people.sandeep, role: "Expert" },
  { p: me, role: "Member" },
  { p: people.neha, role: "Member" },
];

export function CommunityDetail({ community, onBack }: { community: Community; onBack: () => void }) {
  const { type, health } = communityMeta(community);
  const [status, setStatus] = useState<CommunityStatus>(communityMeta(community).status);
  const [reports, setReports] = useState([
    { id: "r1", kind: "Post", subject: "“Guaranteed 3× returns in 30 days…”", reason: "Spam / scam", by: "AI filter" },
    { id: "r2", kind: "Member", subject: "Deepak Rao", reason: "Harassment in comments", by: "3 members" },
    { id: "r3", kind: "Product", subject: "Counterfeit branded goods", reason: "Counterfeit", by: "AI filter" },
  ]);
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
                      <p className="text-[12px] font-semibold text-ink-2">{health >= 85 ? "Excellent community" : health >= 70 ? "Healthy" : "Needs attention"}</p>
                    </div>
                  </Panel>
                  <div className="grid grid-cols-2 gap-3 lg:col-span-2">
                    <Kpi label="Members" value={community.members} icon={Users} tone="brand" />
                    <Kpi label="Active (7d)" value="1.2k" icon={TrendingUp} tone="success" />
                    <Kpi label="Marketplace GMV" value="₹42L" icon={Store} tone="warning" />
                    <Kpi label="Open reports" value={`${reports.length}`} icon={Flag} tone="danger" />
                  </div>
                </div>
                <Panel title="AI summary">
                  <p className="text-[13px] leading-relaxed text-ink-2">
                    <Sparkles className="mr-1 inline size-3.5 text-ai" />
                    Strong, low-spam community with healthy marketplace activity and steady weekly growth. Moderation load is light.
                    Recommend converting to an Official community and seeding 2 expert AMAs to lift engagement.
                  </p>
                </Panel>
                <Panel title="Leadership">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ROSTER.filter((m) => m.role !== "Member").map((m) => (
                      <div key={m.p.name} className="flex items-center gap-2.5 rounded-xl bg-card-2 p-2.5">
                        <Avatar name={m.p.name} size={34} />
                        <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-bold">{m.p.name}</p><p className="truncate text-[11px] text-ink-3">{m.p.company}</p></div>
                        {m.role === "Owner" ? <span className="pill bg-gold/10 font-semibold text-gold">Owner</span> : <Pill tone="muted">{m.role}</Pill>}
                      </div>
                    ))}
                  </div>
                </Panel>
              </div>
            ),
          },
          { id: "members", label: "Members", content: <MembersTab /> },
          { id: "reports", label: "Reports", content: <ReportsTab reports={reports} setReports={setReports} /> },
          { id: "audit", label: "Audit", content: <AuditTab name={community.name} /> },
          { id: "settings", label: "Settings", content: <SettingsTab /> },
        ]}
      />
    </div>
  );
}

function MembersTab() {
  return (
    <Table head={["Member", "Role", "Trust", "Actions"]}>
      {ROSTER.map((m) => (
        <tr key={m.p.name}>
          <td className="px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <Avatar name={m.p.name} size={30} />
              <div className="min-w-0"><p className="truncate font-semibold">{m.p.name}</p><p className="truncate text-[11px] text-ink-3">{m.p.company}</p></div>
            </div>
          </td>
          <td className="px-4 py-2.5"><Pill tone="muted">{m.role}</Pill></td>
          <td className="px-4 py-2.5 font-semibold">{m.p.trust ?? "—"}</td>
          <td className="px-4 py-2.5">
            <div className="flex justify-end gap-1.5">
              <button onClick={() => toast("Message opened", "info")} className={btn("soft", "sm")}>Message</button>
              <button onClick={() => toast(`${m.p.name} promoted to moderator`, "success")} className={btn("soft", "sm")}>Promote</button>
              <button onClick={() => toast(`${m.p.name} removed`, "danger")} aria-label="Remove" className={btn("soft", "sm")}><Ban className="size-3.5 text-danger" /></button>
            </div>
          </td>
        </tr>
      ))}
    </Table>
  );
}

function ReportsTab({ reports, setReports }: { reports: { id: string; kind: string; subject: string; reason: string; by: string }[]; setReports: (fn: (r: { id: string; kind: string; subject: string; reason: string; by: string }[]) => { id: string; kind: string; subject: string; reason: string; by: string }[]) => void }) {
  function act(id: string, msg: string, tone: "success" | "danger" | "info") {
    setReports((r) => r.filter((x) => x.id !== id));
    toast(msg, tone);
  }
  if (reports.length === 0) return <div className="card p-6 text-center text-sm text-ink-3">No open reports — this community is clean 🎉</div>;
  return (
    <div className="space-y-2">
      {reports.map((r) => (
        <div key={r.id} className="card flex flex-wrap items-center gap-3 p-3.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger"><Flag className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[13px] font-bold">{r.subject} {r.by === "AI filter" && <Pill tone="ai"><Sparkles className="size-3" /> AI</Pill>}</p>
            <p className="text-[11px] text-ink-3">{r.kind} · {r.reason} · by {r.by}</p>
          </div>
          <button onClick={() => act(r.id, "Report dismissed", "info")} className={btn("soft", "sm")}>Dismiss</button>
          <button onClick={() => act(r.id, "Content removed", "danger")} className={btn("primary", "sm")}>Remove</button>
        </div>
      ))}
    </div>
  );
}

function AuditTab({ name }: { name: string }) {
  const events = [
    { t: "Mar 2024", e: `${name} created` },
    { t: "Mar 2024", e: "Submitted for review" },
    { t: "Mar 2024", e: "Approved by admin@unikbiz" },
    { t: "Apr 2024", e: "Moderator added: Arjun Mehta" },
    { t: "May 2024", e: "Marketplace enabled" },
    { t: "Jul 2024", e: "Event created: Sourcing meetup" },
    { t: "2 days ago", e: "Rules updated" },
    { t: "Today", e: "Announcement posted" },
  ];
  return (
    <Panel title="Audit timeline" sub="Every action is logged">
      <div className="space-y-0">
        {events.map((ev, i) => (
          <div key={i} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className="size-2.5 shrink-0 rounded-full bg-brand" />
              {i < events.length - 1 && <span className="w-px flex-1 bg-line" />}
            </div>
            <div className="pb-4"><p className="text-[13px] font-semibold">{ev.e}</p><p className="text-[11px] text-ink-3">{ev.t}</p></div>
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
          {["Feed", "Marketplace", "Events", "Learning", "Jobs", "Mentorship", "AI Assistant"].map((m) => (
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
