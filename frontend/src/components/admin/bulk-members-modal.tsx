"use client";

import { useState } from "react";
import { Loader2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { JOURNEY_STAGES } from "@/lib/uniklife";
import {
  bulkUpdateMembers,
  describeBatchRules,
  monthsLabel,
  type MemberBatch,
  type MemberPatch,
  type MembershipTier,
} from "@/lib/admin-membership";

const NO_CHANGE = "";
const REMOVE = "__remove__";
const NEW = "__new__";

type DateMode = "keep" | "recompute" | "date" | "months" | "clear";

/** Change level / batch / membership / LMS end date for many members at once.
    Every control starts on "no change", so a member's other details are never touched by accident. */
export function BulkMembersModal({
  ids,
  batches,
  tiers,
  onClose,
  onDone,
}: {
  ids: string[];
  batches: MemberBatch[];
  tiers: MembershipTier[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [level, setLevel] = useState(NO_CHANGE);
  const [batch, setBatch] = useState(NO_CHANGE);
  const [newBatch, setNewBatch] = useState("");
  const [tier, setTier] = useState(NO_CHANGE);
  const [mode, setMode] = useState<DateMode>("keep");
  const [date, setDate] = useState("");
  const [months, setMonths] = useState("");
  const [recompute, setRecompute] = useState(true);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);

  const n = ids.length.toLocaleString("en-IN");
  const batchChosen = batch !== NO_CHANGE;
  const tierChosen = tier !== NO_CHANGE;

  function buildPatch(): { patch: MemberPatch; createBatch: boolean; error?: string } {
    const patch: MemberPatch = {};
    let createBatch = false;
    if (level) patch.level = level;
    if (batch === REMOVE) patch.batch = null;
    else if (batch === NEW) {
      if (!newBatch.trim()) return { patch, createBatch, error: "Type the new batch code" };
      patch.batch = newBatch.trim();
      createBatch = true;
    } else if (batch) patch.batch = batch;
    if (tier) patch.membershipTier = tier;
    if (mode === "date") {
      if (!date) return { patch, createBatch, error: "Pick the LMS end date" };
      patch.validUntil = date;
    } else if (mode === "months") {
      const m = Number(months);
      if (!Number.isInteger(m) || m < 1 || m > 120) return { patch, createBatch, error: "Months must be a whole number from 1 to 120" };
      patch.validityMonths = m;
    } else if (mode === "clear") patch.clearValidity = true;
    else if (mode === "recompute") patch.recompute = true;
    return { patch, createBatch };
  }

  const summary: string[] = [];
  if (level) summary.push(`level → ${JOURNEY_STAGES.find((s) => s.key === level)?.code ?? level}`);
  if (batch === REMOVE) summary.push("remove from their batch");
  else if (batch === NEW) summary.push(`batch → ${newBatch.trim() || "new batch"} (created)`);
  else if (batch) summary.push(`batch → ${batches.find((b) => b.id === batch || b.code === batch)?.code ?? batch}`);
  if (tier) summary.push(`membership → ${tiers.find((t) => t.key === tier)?.name ?? tier}`);
  if (mode === "date" && date) summary.push(`LMS access ends ${date}`);
  if (mode === "months" && months) summary.push(`LMS access ${monthsLabel(Number(months))} from today`);
  if (mode === "clear") summary.push("remove the LMS time limit");
  if (mode === "recompute") summary.push("recalculate LMS end date from batch + membership");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const built = buildPatch();
    if (built.error) return toast(built.error, "danger");
    if (summary.length === 0) return toast("Nothing to change — pick at least one thing", "danger");
    const ok = await confirmDialog({
      title: `Update ${n} member${ids.length === 1 ? "" : "s"}?`,
      description: `This will: ${summary.join("; ")}. Everything else about them stays as it is, and each change is recorded in the audit log.`,
      confirmLabel: "Update members",
      tone: ids.length > 50 ? "danger" : "primary",
    });
    if (!ok) return;
    setBusy(true);
    const res = await bulkUpdateMembers(ids, built.patch, {
      createBatch: built.createBatch,
      recomputeValidity: recompute,
      reason: reason.trim() || undefined,
      onProgress: (d, t) => setProgress([d, t]),
    });
    setBusy(false);
    if (res.error) return toast(res.error, "danger");
    const bits = [
      res.levelChanged ? `${res.levelChanged.toLocaleString("en-IN")} level${res.levelChanged === 1 ? "" : "s"} changed` : "",
      res.membershipChanged ? `${res.membershipChanged.toLocaleString("en-IN")} membership${res.membershipChanged === 1 ? "" : "s"} updated` : "",
      res.validitySet ? `${res.validitySet.toLocaleString("en-IN")} end date${res.validitySet === 1 ? "" : "s"} set` : "",
    ].filter(Boolean);
    toast(bits.length ? bits.join(" · ") : "Nothing needed changing — they already matched", "success");
    if (res.validitySkippedPast > 0) {
      toast(`${res.validitySkippedPast.toLocaleString("en-IN")} end date${res.validitySkippedPast === 1 ? " was" : "s were"} not set because that period has already ended. Set a date by hand if you want them to expire.`, "info");
    }
    onDone();
  }

  return (
    <Modal
      open
      onClose={busy ? () => {} : onClose}
      title={`Update ${n} member${ids.length === 1 ? "" : "s"}`}
      sub="Only the things you change below are touched. Leave a control on “No change” to keep it as it is."
      size="md"
    >
      <form onSubmit={submit} className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Member level">
            <select className="input w-full" value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value={NO_CHANGE}>No change</option>
              {JOURNEY_STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.code}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Membership">
            <select className="input w-full" value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value={NO_CHANGE}>No change</option>
              {tiers
                .filter((t) => t.active)
                .map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name} ({monthsLabel(t.validityMonths)})
                  </option>
                ))}
            </select>
          </Field>
        </div>

        <Field label="Batch">
          <select className="input w-full" value={batch} onChange={(e) => setBatch(e.target.value)}>
            <option value={NO_CHANGE}>No change</option>
            <option value={REMOVE}>Remove from their batch</option>
            {batches
              .filter((b) => b.active)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code}
                  {b.name ? ` — ${b.name}` : ""} · {describeBatchRules(b)}
                </option>
              ))}
            <option value={NEW}>+ New batch…</option>
          </select>
        </Field>
        {batch === NEW && (
          <Field label="New batch code">
            <input className="input w-full" placeholder="e.g. Batch 14" value={newBatch} onChange={(e) => setNewBatch(e.target.value)} autoFocus />
            <p className="mt-1 text-[11px] text-ink-3">Created with no time limit. Set its months or end date later in Batches &amp; plans.</p>
          </Field>
        )}

        <Field label="LMS access end">
          <select className="input w-full" value={mode} onChange={(e) => setMode(e.target.value as DateMode)}>
            <option value="keep">No change{batchChosen || tierChosen ? " (recalculated automatically — see below)" : ""}</option>
            <option value="recompute">Recalculate from batch + membership</option>
            <option value="date">Set an end date…</option>
            <option value="months">Set months of access from today…</option>
            <option value="clear">Remove the time limit (unlimited)</option>
          </select>
        </Field>
        {mode === "date" && (
          <Field label="Access ends on (end of that day, India time)">
            <input type="date" className="input w-full" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        )}
        {mode === "months" && (
          <Field label="Months of access, counted from today">
            <input type="number" min={1} max={120} className="input w-full" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="e.g. 6" />
          </Field>
        )}

        {(batchChosen || tierChosen) && mode === "keep" && (
          <label className="flex items-start gap-2 rounded-xl border border-line bg-card-2/60 p-2.5 text-xs text-ink-2">
            <input type="checkbox" className="mt-0.5" checked={recompute} onChange={(e) => setRecompute(e.target.checked)} />
            <span>
              <b>Recalculate each member&apos;s end date</b> from their new batch / membership (the later of the two wins). Untick to
              keep every member&apos;s current end date exactly as it is.
            </span>
          </label>
        )}

        <Field label="Reason (optional, saved in the audit log)">
          <input className="input w-full" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Batch 14 onboarding" />
        </Field>

        {summary.length > 0 && (
          <p className="rounded-xl bg-brand/5 px-3 py-2 text-xs text-ink-2">
            <b className="text-brand">Will do:</b> {summary.join(" · ")}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
          {progress && busy && (
            <span className="mr-auto text-xs text-ink-3">
              {progress[0].toLocaleString("en-IN")} / {progress[1].toLocaleString("en-IN")} done…
            </span>
          )}
          <button type="button" onClick={onClose} disabled={busy} className={btn("ghost", "md")}>
            Cancel
          </button>
          <button type="submit" disabled={busy || summary.length === 0} className={cn(btn("primary", "md"), "font-bold")}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            Update {n} member{ids.length === 1 ? "" : "s"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
