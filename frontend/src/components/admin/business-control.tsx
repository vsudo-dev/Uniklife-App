"use client";

import { useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, Clock, Loader2, Lock as LockIcon, Trash2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { hardDeleteBusiness, setBusinessState, type BusinessState } from "@/lib/admin-business";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Panel, Pill, type Tone } from "./widgets";
import type { AdminBusiness } from "./businesses-admin";

/* ---------------------------------------------------------------------------
   Business control — hold, deactivate, delete, restore, permanent delete.
   Same rules as member account control: every action says what it does, asks
   for a reason where it takes the listing off the directory, and is written to
   the activity log. Only the business is ever touched — never its owner's
   account.
--------------------------------------------------------------------------- */

export const BUSINESS_STATUS_LABEL: Record<BusinessState, string> = {
  draft: "draft",
  active: "active",
  suspended: "on hold",
  deactivated: "deactivated",
  deleted: "deleted",
};

const TONE: Record<BusinessState, Tone> = {
  draft: "warning",
  active: "success",
  suspended: "warning",
  deactivated: "muted",
  deleted: "muted",
};

const STATE_COPY: Record<BusinessState, string> = {
  draft: "Being set up. Not shown in the public directory until published.",
  active: "Live. Shown in the directory when published.",
  suspended: "On hold. Hidden from the directory. The owner cannot lift the hold themselves.",
  deactivated: "Closed but kept. Hidden from the directory. Can be restored at any time.",
  deleted: "Deleted (hidden). The record is kept and can be restored.",
};

type Action = "suspended" | "deactivated" | "deleted" | "active";

const ACTIONS: Record<
  Action,
  { title: string; confirm: string; danger: boolean; needsReason: boolean; effects: string[]; done: (n: string) => string }
> = {
  suspended: {
    title: "Put on hold",
    confirm: "Put on hold",
    danger: true,
    needsReason: true,
    effects: [
      "The listing disappears from the directory and search straight away.",
      "Catalogue, team and history are all kept.",
      "The owner cannot bring it back; only staff can release the hold.",
    ],
    done: (n) => `${n} put on hold`,
  },
  deactivated: {
    title: "Deactivate business",
    confirm: "Deactivate",
    danger: true,
    needsReason: true,
    effects: [
      "The listing is closed and hidden from the directory.",
      "Nothing is deleted — you can reactivate it at any time.",
    ],
    done: (n) => `${n} deactivated`,
  },
  deleted: {
    title: "Delete business (hide)",
    confirm: "Delete business",
    danger: true,
    needsReason: true,
    effects: [
      "The listing is removed from the directory and the owner can no longer use it.",
      "The record is kept, so it can be restored. Use the danger zone for a permanent delete.",
      "The owner's account is not affected.",
    ],
    done: (n) => `${n} deleted`,
  },
  active: {
    title: "Restore / activate",
    confirm: "Activate",
    danger: false,
    needsReason: false,
    effects: ["The listing becomes active and is published, so it shows in the directory again."],
    done: (n) => `${n} activated`,
  },
};

function ActionCard({
  icon,
  title,
  body,
  button,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  button: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-card-2/40 p-3.5">
      <div className="flex items-center gap-2 text-[13px] font-extrabold text-ink">
        {icon}
        {title}
      </div>
      <p className="flex-1 text-[12px] leading-relaxed text-ink-3">{body}</p>
      <button
        type="button"
        onClick={onClick}
        className={cn(btn("soft", "sm"), "w-full justify-center", danger && "text-danger")}
      >
        {button}
      </button>
    </div>
  );
}

export function BusinessControlTab({
  business,
  onChanged,
  onDeleted,
}: {
  business: AdminBusiness;
  /** Called after a state change so the parent can reload. */
  onChanged: (patch: Partial<AdminBusiness>) => void;
  /** Called after a permanent delete — the record no longer exists. */
  onDeleted: () => void;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delReason, setDelReason] = useState("");
  const [delName, setDelName] = useState("");

  const status = business.status as BusinessState;
  const hidden = status === "suspended" || status === "deactivated" || status === "deleted";
  const cfg = action ? ACTIONS[action] : null;
  const nameMatches = delName.trim().toLowerCase() === business.name.trim().toLowerCase();

  function open(a: Action) {
    setReason("");
    setAction(a);
  }

  async function runAction() {
    if (!action || !cfg) return;
    if (cfg.needsReason && !reason.trim()) return;
    setBusy(true);
    const res = await setBusinessState(business.id, action, reason.trim() || undefined);
    setBusy(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    toast(cfg.done(business.name), action === "active" ? "success" : "danger");
    onChanged({ status: action, published: action === "active" });
    setAction(null);
  }

  async function runDelete() {
    setBusy(true);
    const res = await hardDeleteBusiness(business.id, delReason.trim(), delName.trim());
    setBusy(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    toast(`${business.name} permanently deleted`, "danger");
    setDelOpen(false);
    onDeleted();
  }

  return (
    <div className="space-y-4">
      <Panel title="Current state" sub="What this listing is doing right now">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={TONE[status]}>{BUSINESS_STATUS_LABEL[status]}</Pill>
          {hidden && (
            <Pill tone="danger">
              <LockIcon className="size-3" /> hidden from directory
            </Pill>
          )}
          {!business.published && status === "active" && <Pill tone="warning">unpublished</Pill>}
        </div>
        <p className="mt-2 text-[13px] text-ink-2">{STATE_COPY[status]}</p>
      </Panel>

      <Panel title="Visibility" sub="Reversible. Nothing is permanently removed.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(hidden || status === "draft") && (
            <ActionCard
              icon={<CheckCircle2 className="size-4 text-success" />}
              title={status === "draft" ? "Activate" : "Restore"}
              body={status === "draft" ? "Approve this listing and publish it." : "Bring the listing back and publish it."}
              button={status === "draft" ? "Activate business" : "Restore business"}
              onClick={() => open("active")}
            />
          )}
          {(status === "active" || status === "draft") && (
            <ActionCard
              icon={<Clock className="size-4 text-warning" />}
              title="Put on hold"
              body="Temporary — for a review or a complaint. Hidden until staff release it."
              button="Put on hold"
              onClick={() => open("suspended")}
            />
          )}
          {status !== "deactivated" && status !== "deleted" && (
            <ActionCard
              icon={<Ban className="size-4 text-ink-3" />}
              title="Deactivate"
              body="Close the listing but keep everything. Can be reactivated at any time."
              button="Deactivate business"
              onClick={() => open("deactivated")}
            />
          )}
          {status !== "deleted" && (
            <ActionCard
              icon={<Trash2 className="size-4 text-danger" />}
              title="Delete (hide)"
              body="Remove it from the directory and from the owner. The record is kept and can be restored."
              button="Delete business"
              danger
              onClick={() => open("deleted")}
            />
          )}
        </div>
      </Panel>

      <Panel title="Danger zone" sub="Cannot be undone">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl text-[13px] text-ink-2">
            <p className="flex items-center gap-1.5 font-bold text-danger">
              <AlertTriangle className="size-4" /> Delete this business permanently
            </p>
            <p className="mt-1 text-ink-3">
              Removes the business record, with its catalogue and team links. The owner&apos;s account is kept. Prefer{" "}
              <b className="text-ink-2">Deactivate</b> or <b className="text-ink-2">Delete (hide)</b> unless it must be
              erased.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDelReason("");
              setDelName("");
              setDelOpen(true);
            }}
            className={cn(btn("soft", "sm"), "text-danger")}
          >
            <Trash2 className="size-3.5" /> Delete forever…
          </button>
        </div>
      </Panel>

      <Modal
        open={!!action}
        onClose={() => !busy && setAction(null)}
        title={cfg ? `${cfg.title} — ${business.name}` : ""}
        footer={
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setAction(null)} className={btn("soft", "md", "flex-1")}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || (cfg?.needsReason && !reason.trim())}
              onClick={() => void runAction()}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4.5 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-40",
                cfg?.danger ? "bg-danger" : "bg-brand",
              )}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              {cfg?.confirm}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-2">
            {cfg?.effects.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">
              Reason {cfg?.needsReason ? "(required, saved to the activity log)" : "(optional)"}
            </span>
            <textarea
              rows={3}
              className="input w-full py-2"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this being done?"
            />
          </label>
        </div>
      </Modal>

      <Modal
        open={delOpen}
        onClose={() => !busy && setDelOpen(false)}
        title={`Delete ${business.name} permanently?`}
        sub="This cannot be undone."
        footer={
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setDelOpen(false)} className={btn("soft", "md", "flex-1")}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !nameMatches || !delReason.trim()}
              onClick={() => void runDelete()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-danger px-4.5 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Delete forever
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="rounded-xl bg-danger/10 p-3 text-[12.5px] text-ink-2">
            <p className="font-bold text-danger">What happens</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>The business record is erased, along with its catalogue and team links.</li>
              <li>The owner&apos;s account and everything else of theirs stay.</li>
              <li>The deletion and your reason stay in the activity log.</li>
            </ul>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">Reason (required, saved to the activity log)</span>
            <textarea rows={2} className="input w-full py-2" value={delReason} onChange={(e) => setDelReason(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">
              Type <span className="font-mono text-ink">{business.name}</span> to confirm
            </span>
            <input
              className="input w-full"
              value={delName}
              onChange={(e) => setDelName(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}
