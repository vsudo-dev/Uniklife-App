"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Gift,
  IndianRupee,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  adminListAllInvites,
  adminStats,
  adminUpdateInviteStatus,
  DEFAULT_REFERRAL_SETTINGS,
  deleteMilestone,
  formatInr,
  getReferralSettings,
  listMilestones,
  loadReferralLeaderboard,
  saveMilestone,
  saveReferralSettings,
  type ReferralInvite,
  type ReferralLeaderRow,
  type ReferralMilestone,
  type ReferralProgramSettings,
} from "@/lib/referrals";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

const STATUS_TONE: Record<string, Tone> = {
  pending: "warning",
  signed_up: "info",
  activated: "success",
  rewarded: "brand",
  rejected: "danger",
};

export function ReferralsAdmin() {
  const [settings, setSettings] = useState<ReferralProgramSettings>(DEFAULT_REFERRAL_SETTINGS);
  const [milestones, setMilestones] = useState<ReferralMilestone[]>([]);
  const [invites, setInvites] = useState<ReferralInvite[]>([]);
  const [leaderboard, setLeaderboard] = useState<ReferralLeaderRow[]>([]);
  const [stats, setStats] = useState({
    invites: 0,
    signedUp: 0,
    activated: 0,
    totalPaidInr: 0,
    pendingInr: 0,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editMs, setEditMs] = useState<ReferralMilestone | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [st, ms, inv, lb, ad] = await Promise.all([
      getReferralSettings(),
      listMilestones(),
      adminListAllInvites(120),
      loadReferralLeaderboard(null, 25),
      adminStats(),
    ]);
    setSettings(st);
    setMilestones(ms);
    setInvites(inv);
    setLeaderboard(lb);
    setStats(ad);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProgram() {
    setSaving(true);
    const res = await saveReferralSettings(settings);
    setSaving(false);
    if (!res.ok) {
      toast(res.error || "Could not save", "danger");
      return;
    }
    toast("Invite & earn program saved", "success");
  }

  async function setInviteStatus(id: string, status: ReferralInvite["status"]) {
    const res = await adminUpdateInviteStatus(id, status);
    if (!res.ok) {
      toast(res.error || "Update failed", "danger");
      return;
    }
    toast(`Invite marked ${status.replace("_", " ")}`, "success");
    void load();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading referral program…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHead
        title="Invite & earn"
        sub="Program offers, milestones, referrals ledger and leaderboard"
        actions={
          <button type="button" onClick={() => void load()} className={btn("soft", "sm")}>
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Invites" value={String(stats.invites)} icon={Users} />
        <Kpi label="Signed up" value={String(stats.signedUp)} icon={Users} />
        <Kpi label="Activated" value={String(stats.activated)} icon={Trophy} />
        <Kpi label="Paid / approved" value={formatInr(stats.totalPaidInr)} icon={IndianRupee} />
        <Kpi label="Pending payout" value={formatInr(stats.pendingInr)} icon={Gift} />
      </div>

      <Tabs
        items={[
          {
            id: "program",
            label: "Program & offers",
            content: (
              <ProgramTab
                settings={settings}
                setSettings={setSettings}
                saving={saving}
                onSave={() => void saveProgram()}
              />
            ),
          },
          {
            id: "milestones",
            label: "Challenges",
            content: (
              <MilestonesTab
                milestones={milestones}
                onAdd={() =>
                  setEditMs({
                    id: "",
                    title: "",
                    requiredActivated: 5,
                    rewardLabel: "",
                    rewardInr: 0,
                    giftLabel: "",
                    sortOrder: milestones.length + 1,
                    active: true,
                  })
                }
                onEdit={setEditMs}
                onDelete={async (id) => {
                  const ok = await confirmDialog({
                    title: "Delete challenge?",
                    description: "This removes the milestone from the member app.",
                    tone: "danger",
                    confirmLabel: "Delete",
                  });
                  if (!ok) return;
                  const res = await deleteMilestone(id);
                  if (!res.ok) toast(res.error || "Failed", "danger");
                  else {
                    toast("Challenge deleted", "success");
                    void load();
                  }
                }}
              />
            ),
          },
          {
            id: "invites",
            label: "Referrals",
            content: (
              <InvitesTab invites={invites} onStatus={setInviteStatus} />
            ),
          },
          {
            id: "leaderboard",
            label: "Leaderboard",
            content: <LeaderboardTab rows={leaderboard} />,
          },
        ]}
      />

      {editMs && (
        <MilestoneModal
          value={editMs}
          onClose={() => setEditMs(null)}
          onSave={async (m) => {
            const res = await saveMilestone(m);
            if (!res.ok) {
              toast(res.error || "Could not save challenge", "danger");
              return;
            }
            toast("Challenge saved", "success");
            setEditMs(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function ProgramTab({
  settings,
  setSettings,
  saving,
  onSave,
}: {
  settings: ReferralProgramSettings;
  setSettings: (s: ReferralProgramSettings) => void;
  saving: boolean;
  onSave: () => void;
}) {
  function set<K extends keyof ReferralProgramSettings>(k: K, v: ReferralProgramSettings[K]) {
    setSettings({ ...settings, [k]: v });
  }

  return (
    <div className="space-y-4">
      <Panel title="Program status" sub="Master switch for Invite & earn">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
          <div>
            <p className="text-[13px] font-semibold">Program enabled</p>
            <p className="text-[11px] text-ink-3">When off, members still see history but offers pause</p>
          </div>
          <Switch on={settings.enabled} onToggle={() => set("enabled", !settings.enabled)} label="Enabled" />
        </div>
      </Panel>

      <Panel title="Money & gifts offered" sub="Shown on /refer and public invite end page">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cash on signup (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={settings.perSignupInr}
              onChange={(e) => set("perSignupInr", Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Cash on activation (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={settings.perActivatedInr}
              onChange={(e) => set("perActivatedInr", Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Invitee welcome gift">
            <input
              className="input"
              value={settings.inviteeBonusLabel}
              onChange={(e) => set("inviteeBonusLabel", e.target.value)}
              placeholder="7 days Premium free"
            />
          </Field>
          <Field label="Default gift label (referrer)">
            <input
              className="input"
              value={settings.defaultGiftLabel}
              onChange={(e) => set("defaultGiftLabel", e.target.value)}
              placeholder="Premium days + AI credits"
            />
          </Field>
        </div>
      </Panel>

      <Panel title="Copy — member app" sub="/refer hero">
        <div className="grid gap-3">
          <Field label="Hero title">
            <input
              className="input"
              value={settings.heroTitle}
              onChange={(e) => set("heroTitle", e.target.value)}
            />
          </Field>
          <Field label="Hero subtitle">
            <textarea
              className="input min-h-20 resize-y"
              value={settings.heroSubtitle}
              onChange={(e) => set("heroSubtitle", e.target.value)}
            />
          </Field>
        </div>
      </Panel>

      <Panel title="Invite end page" sub="Public /i/[code] landing">
        <div className="grid gap-3">
          <Field label="Title">
            <input
              className="input"
              value={settings.endPageTitle}
              onChange={(e) => set("endPageTitle", e.target.value)}
            />
          </Field>
          <Field label="Body">
            <textarea
              className="input min-h-20 resize-y"
              value={settings.endPageBody}
              onChange={(e) => set("endPageBody", e.target.value)}
            />
          </Field>
          <Field label="Primary CTA">
            <input
              className="input"
              value={settings.endPageCta}
              onChange={(e) => set("endPageCta", e.target.value)}
            />
          </Field>
        </div>
      </Panel>

      <Panel title="Legal links" sub="Terms & privacy shown under program">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Terms path">
            <input
              className="input font-mono text-[12px]"
              value={settings.termsPath}
              onChange={(e) => set("termsPath", e.target.value)}
            />
          </Field>
          <Field label="Privacy path">
            <input
              className="input font-mono text-[12px]"
              value={settings.privacyPath}
              onChange={(e) => set("privacyPath", e.target.value)}
            />
          </Field>
        </div>
        <p className="mt-2 text-[11px] text-ink-3">
          Create matching legal pages in CMS → Legal (e.g. referral-terms, privacy).
        </p>
      </Panel>

      <button
        type="button"
        disabled={saving}
        onClick={onSave}
        className={cn(btn("primary", "md"), "min-h-10")}
      >
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
        Save program
      </button>
    </div>
  );
}

function MilestonesTab({
  milestones,
  onAdd,
  onEdit,
  onDelete,
}: {
  milestones: ReferralMilestone[];
  onAdd: () => void;
  onEdit: (m: ReferralMilestone) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <Panel
      title="Challenges / milestones"
      sub="Shown on member Invite & earn · Challenges tab"
      action={
        <button type="button" onClick={onAdd} className={btn("primary", "sm")}>
          <Plus className="size-3.5" /> Add
        </button>
      }
    >
      {!milestones.length ? (
        <p className="py-6 text-center text-[13px] text-ink-3">No challenges yet.</p>
      ) : (
        <Table head={["Title", "Need", "Cash", "Gift", "Status", ""]}>
          {milestones.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-2.5 font-semibold">{m.title}</td>
              <td className="px-4 py-2.5">{m.requiredActivated} activated</td>
              <td className="px-4 py-2.5">{formatInr(m.rewardInr)}</td>
              <td className="px-4 py-2.5">{m.giftLabel || m.rewardLabel || "—"}</td>
              <td className="px-4 py-2.5">
                {m.active ? <Pill tone="success">Active</Pill> : <Pill tone="muted">Off</Pill>}
              </td>
              <td className="px-4 py-2.5">
                <span className="flex gap-1">
                  <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(m)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={cn(btn("soft", "sm"), "text-danger")}
                    onClick={() => onDelete(m.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function InvitesTab({
  invites,
  onStatus,
}: {
  invites: ReferralInvite[];
  onStatus: (id: string, status: ReferralInvite["status"]) => void;
}) {
  return (
    <Panel title="All referrals" sub="Track signup → activation → reward">
      {!invites.length ? (
        <p className="py-8 text-center text-[13px] text-ink-3">
          No referral rows yet. They appear when invitees sign up with a code.
        </p>
      ) : (
        <Table head={["Invitee", "Code", "Status", "Reward", "Actions"]}>
          {invites.map((i) => (
            <tr key={i.id}>
              <td className="px-4 py-2.5">
                <p className="font-semibold">{i.inviteeName || i.inviteeEmail || "—"}</p>
                <p className="text-[10px] text-ink-3">{i.createdAt?.slice(0, 10)}</p>
              </td>
              <td className="px-4 py-2.5 font-mono text-[12px]">{i.code}</td>
              <td className="px-4 py-2.5">
                <Pill tone={STATUS_TONE[i.status] || "muted"}>
                  {i.status.replace("_", " ")}
                </Pill>
              </td>
              <td className="px-4 py-2.5">{formatInr(i.rewardInr)}</td>
              <td className="px-4 py-2.5">
                <span className="flex flex-wrap gap-1">
                  {i.status === "signed_up" && (
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={() => onStatus(i.id, "activated")}
                    >
                      Mark activated
                    </button>
                  )}
                  {(i.status === "activated" || i.status === "signed_up") && (
                    <button
                      type="button"
                      className={btn("primary", "sm")}
                      onClick={() => onStatus(i.id, "rewarded")}
                    >
                      Mark rewarded
                    </button>
                  )}
                  {i.status !== "rejected" && (
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onStatus(i.id, "rejected")}
                    >
                      Reject
                    </button>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function LeaderboardTab({ rows }: { rows: ReferralLeaderRow[] }) {
  return (
    <Panel title="Invite leaderboard" sub="Ranked by activated referrals, then earnings">
      {!rows.length ? (
        <p className="py-8 text-center text-[13px] text-ink-3">No leaderboard data yet.</p>
      ) : (
        <Table head={["#", "Member", "Invited", "Signed", "Activated", "Earned"]}>
          {rows.map((r) => (
            <tr key={r.userId}>
              <td className="px-4 py-2.5 font-black tabular-nums">{r.rank}</td>
              <td className="px-4 py-2.5 font-semibold">{r.name}</td>
              <td className="px-4 py-2.5">{r.invited}</td>
              <td className="px-4 py-2.5">{r.signedUp}</td>
              <td className="px-4 py-2.5">{r.activated}</td>
              <td className="px-4 py-2.5 font-semibold">{formatInr(r.earnedInr)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function MilestoneModal({
  value,
  onClose,
  onSave,
}: {
  value: ReferralMilestone;
  onClose: () => void;
  onSave: (m: ReferralMilestone) => void;
}) {
  const [form, setForm] = useState(value);
  return (
    <Modal open onClose={onClose} title={value.id ? "Edit challenge" : "New challenge"} size="md">
      <div className="space-y-3">
        <Field label="Title">
          <input
            className="input"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <Field label="Activated referrals required">
          <input
            className="input"
            type="number"
            min={1}
            value={form.requiredActivated}
            onChange={(e) =>
              setForm({ ...form, requiredActivated: Math.max(1, Number(e.target.value) || 1) })
            }
          />
        </Field>
        <Field label="Reward label">
          <input
            className="input"
            value={form.rewardLabel}
            onChange={(e) => setForm({ ...form, rewardLabel: e.target.value })}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cash (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={form.rewardInr}
              onChange={(e) => setForm({ ...form, rewardInr: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Gift label">
            <input
              className="input"
              value={form.giftLabel}
              onChange={(e) => setForm({ ...form, giftLabel: e.target.value })}
            />
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
          <span className="text-[13px] font-semibold">Active</span>
          <Switch
            on={form.active}
            onToggle={() => setForm({ ...form, active: !form.active })}
            label="Active"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btn("soft", "sm")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            onClick={() => {
              if (!form.title.trim()) {
                toast("Title required", "danger");
                return;
              }
              onSave(form);
            }}
          >
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
