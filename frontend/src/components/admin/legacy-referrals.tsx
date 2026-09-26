"use client";

/**
 * The OLD referral scheme, kept whole and kept apart.
 *
 * `referral_codes` / `referral_invites` / `referral_earnings` /
 * `referral_milestones` and `system_settings['referral_program']` are still
 * live, and they are the only attribution that has ever actually fired on this
 * platform. People are owed money in here.
 *
 * So it stays administrable — and it stays in its own tab, with its own totals,
 * loading on its own. The console this replaced blended the two systems with
 * `||` fallbacks ("affiliate GMV, or failing that the old paid figure times
 * three"), which produced headline numbers that nobody could reconstruct or
 * defend. A number that is sometimes one thing and sometimes another is not a
 * number. These totals are only ever the old scheme's.
 */

import { useCallback, useEffect, useState } from "react";
import { Gift, Loader2, Plus, Save, Trash2, Trophy } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/lib/confirm";
import {
  adminListAllInvites,
  adminStats,
  adminUpdateInviteStatus,
  DEFAULT_REFERRAL_SETTINGS,
  deleteMilestone,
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
import { formatInr } from "@/lib/affiliates";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { LoadError, when } from "./affiliate-bits";
import { Kpi, Panel, Pill, Table, type Tone } from "./widgets";

const INVITE_TONE: Record<ReferralInvite["status"], Tone> = {
  pending: "muted",
  signed_up: "info",
  activated: "success",
  rewarded: "brand",
  rejected: "danger",
};

type LegacyData = {
  settings: ReferralProgramSettings;
  milestones: ReferralMilestone[];
  invites: ReferralInvite[];
  leaderboard: ReferralLeaderRow[];
  stats: { invites: number; signedUp: number; activated: number; totalPaidInr: number; pendingInr: number };
};

export function LegacyReferralsPanel() {
  const [data, setData] = useState<LegacyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<ReferralProgramSettings>(DEFAULT_REFERRAL_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [editMilestone, setEditMilestone] = useState<ReferralMilestone | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, milestones, invites, leaderboard, stats] = await Promise.all([
        getReferralSettings(),
        listMilestones(),
        adminListAllInvites(100),
        loadReferralLeaderboard(null, 20),
        adminStats(),
      ]);
      setSettings(s);
      setData({ settings: s, milestones, invites, leaderboard, stats });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The old referral tables did not answer");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onInviteStatus(id: string, status: ReferralInvite["status"]) {
    const res = await adminUpdateInviteStatus(id, status);
    if (!res.ok) {
      toast(res.error || "Could not update that invite", "danger");
      return;
    }
    toast(`Invite marked ${status.replace("_", " ")}`, "success");
    void load();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-4 animate-spin text-brand" /> Reading the old referral scheme…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card border-warning/30 bg-warning/5 p-4">
        <p className="text-sm font-bold">The old referral scheme — invite and earn</p>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-2">
          A separate, older system: members invite people, the invitee signs up, and a fixed reward is
          paid on signup or activation. It still runs, and it is the only attribution that has ever
          actually paid anyone on this platform, so historical rewards stay administrable here.
          Nothing on this tab is counted in the affiliate figures, and nothing there is counted here.
        </p>
      </div>

      {error && <LoadError message={error} onRetry={() => void load()} />}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Kpi label="Invites sent" value={String(data.stats.invites)} icon={Gift} tone="muted" />
            <Kpi label="Signed up" value={String(data.stats.signedUp)} icon={Trophy} tone="info" />
            <Kpi label="Activated" value={String(data.stats.activated)} icon={Trophy} tone="success" />
            <Kpi label="Rewards paid" value={formatInr(data.stats.totalPaidInr)} icon={Gift} tone="brand" />
            <Kpi label="Rewards pending" value={formatInr(data.stats.pendingInr)} icon={Gift} tone="warning" />
          </div>

          <Panel
            title="Scheme settings"
            sub="What an invite is worth, and what the invitee gets"
            action={
              <button
                type="button"
                className={btn("primary", "sm")}
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  const res = await saveReferralSettings(settings);
                  setSaving(false);
                  if (!res.ok) toast(res.error || "Could not save", "danger");
                  else toast("Referral scheme saved", "success");
                }}
              >
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                Save
              </button>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Cash on signup (₹)">
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={settings.perSignupInr}
                  onChange={(e) => setSettings({ ...settings, perSignupInr: Number(e.target.value) || 0 })}
                />
              </Field>
              <Field label="Cash on activation (₹)">
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={settings.perActivatedInr}
                  onChange={(e) => setSettings({ ...settings, perActivatedInr: Number(e.target.value) || 0 })}
                />
              </Field>
              <Field label="Invitee welcome gift">
                <input
                  className="input"
                  value={settings.inviteeBonusLabel}
                  onChange={(e) => setSettings({ ...settings, inviteeBonusLabel: e.target.value })}
                  placeholder="7 days Premium free"
                />
              </Field>
              <Field label="Referrer gift label">
                <input
                  className="input"
                  value={settings.defaultGiftLabel}
                  onChange={(e) => setSettings({ ...settings, defaultGiftLabel: e.target.value })}
                  placeholder="Premium days + AI credits"
                />
              </Field>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div>
                <p className="text-[13px] font-semibold">Scheme is running</p>
                <p className="text-[11px] text-ink-3">
                  Turning this off hides invite and earn from members. Rewards already owed stay owed.
                </p>
              </div>
              <Switch
                on={settings.enabled}
                onToggle={() => setSettings({ ...settings, enabled: !settings.enabled })}
                label="Referral scheme enabled"
              />
            </div>
          </Panel>

          <Panel
            title="Milestones"
            sub="Bonus cash and gifts at activation thresholds"
            action={
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() =>
                  setEditMilestone({
                    id: "",
                    title: "",
                    requiredActivated: 5,
                    rewardLabel: "",
                    rewardInr: 1000,
                    giftLabel: "",
                    sortOrder: data.milestones.length + 1,
                    active: true,
                  })
                }
              >
                <Plus className="size-3.5" /> Add milestone
              </button>
            }
          >
            {!data.milestones.length ? (
              <p className="py-6 text-center text-[13px] text-ink-3">No milestones configured.</p>
            ) : (
              <Table head={["Title", "Needs", "Cash", "Gift", "Status", ""]}>
                {data.milestones.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 font-semibold">{m.title}</td>
                    <td className="px-4 py-2.5 text-ink-2">{m.requiredActivated} activated</td>
                    <td className="px-4 py-2.5 tabular-nums">{formatInr(m.rewardInr)}</td>
                    <td className="px-4 py-2.5 text-ink-2">{m.giftLabel || m.rewardLabel || "—"}</td>
                    <td className="px-4 py-2.5">
                      {m.active ? <Pill tone="success">Active</Pill> : <Pill tone="muted">Off</Pill>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="flex justify-end gap-1">
                        <button type="button" className={btn("soft", "sm")} onClick={() => setEditMilestone(m)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          className={cn(btn("soft", "sm"), "text-danger")}
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: "Delete this milestone?",
                              description: "It disappears from the member app. Rewards already granted stay.",
                              tone: "danger",
                              confirmLabel: "Delete",
                            });
                            if (!ok) return;
                            const res = await deleteMilestone(m.id);
                            if (!res.ok) toast(res.error || "Could not delete", "danger");
                            else {
                              toast("Milestone deleted", "success");
                              void load();
                            }
                          }}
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

          <Panel title="Invites" sub="Signups attributed to a referral code">
            {!data.invites.length ? (
              <p className="py-6 text-center text-[13px] text-ink-3">No invites recorded.</p>
            ) : (
              <Table head={["Invitee", "Code", "When", "Status", "Reward", ""]}>
                {data.invites.map((i) => (
                  <tr key={i.id}>
                    <td className="px-4 py-2.5 font-semibold">
                      {i.inviteeName || i.inviteeEmail || "—"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{i.code}</td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-3">{when(i.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      <Pill tone={INVITE_TONE[i.status] ?? "muted"}>{i.status.replace("_", " ")}</Pill>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{formatInr(i.rewardInr)}</td>
                    <td className="px-4 py-2.5">
                      <span className="flex flex-wrap justify-end gap-1">
                        {i.status === "signed_up" && (
                          <button
                            type="button"
                            className={btn("soft", "sm")}
                            onClick={() => void onInviteStatus(i.id, "activated")}
                          >
                            Activated
                          </button>
                        )}
                        {(i.status === "activated" || i.status === "signed_up") && (
                          <button
                            type="button"
                            className={btn("primary", "sm")}
                            onClick={() => void onInviteStatus(i.id, "rewarded")}
                          >
                            Rewarded
                          </button>
                        )}
                        {i.status !== "rejected" && (
                          <button
                            type="button"
                            className={cn(btn("soft", "sm"), "text-danger")}
                            onClick={() => void onInviteStatus(i.id, "rejected")}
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

          <Panel title="Leaderboard" sub="Top inviters under the old scheme">
            {!data.leaderboard.length ? (
              <p className="py-6 text-center text-[13px] text-ink-3">Nobody on the board yet.</p>
            ) : (
              <Table head={["#", "Member", "Invited", "Signed up", "Activated", "Earned"]}>
                {data.leaderboard.map((r) => (
                  <tr key={r.userId}>
                    <td className="px-4 py-2.5 font-black tabular-nums">{r.rank}</td>
                    <td className="px-4 py-2.5 font-semibold">{r.name}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.invited}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.signedUp}</td>
                    <td className="px-4 py-2.5 tabular-nums">{r.activated}</td>
                    <td className="px-4 py-2.5 font-semibold tabular-nums text-brand">
                      {formatInr(r.earnedInr)}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>
        </>
      )}

      {editMilestone && (
        <MilestoneModal
          value={editMilestone}
          onClose={() => setEditMilestone(null)}
          onSaved={() => {
            setEditMilestone(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function MilestoneModal({
  value,
  onClose,
  onSaved,
}: {
  value: ReferralMilestone;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(value);
  const [busy, setBusy] = useState(false);

  return (
    <Modal open onClose={onClose} size="md" title={value.id ? "Edit milestone" : "New milestone"}>
      <div className="space-y-3">
        <Field label="Title">
          <input
            className="input"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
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
          <Field label="Cash (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={form.rewardInr}
              onChange={(e) => setForm({ ...form, rewardInr: Number(e.target.value) || 0 })}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Reward label">
            <input
              className="input"
              value={form.rewardLabel}
              onChange={(e) => setForm({ ...form, rewardLabel: e.target.value })}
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
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || !form.title.trim()}
            onClick={async () => {
              setBusy(true);
              const res = await saveMilestone(form);
              setBusy(false);
              if (!res.ok) {
                toast(res.error || "Could not save", "danger");
                return;
              }
              toast("Milestone saved", "success");
              onSaved();
            }}
          >
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
