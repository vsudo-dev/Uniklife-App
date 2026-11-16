"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  Lock as LockIcon,
  Trash2,
  UserCheck,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { AdminUserView } from "@/lib/admin-user";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Panel, Pill, type Tone } from "./widgets";
import { USER_STATUS_LABEL, type AdminUser, type UserStatus } from "./data";

/* ---------------------------------------------------------------------------
   Account control — the one place staff hold, deactivate, ban, restore or
   delete a member. Every action asks for a reason, says plainly what it will
   do, and goes through admin-ops, which also sets the auth-level ban that
   actually stops the member signing in.
--------------------------------------------------------------------------- */

const TONE: Record<UserStatus, Tone> = {
  active: "success",
  pending: "warning",
  suspended: "warning",
  deactivated: "muted",
  banned: "danger",
};

const STATE_COPY: Record<UserStatus, string> = {
  active: "Signing in normally. Visible in the directory.",
  pending: "Awaiting approval. Not yet shown in the directory.",
  suspended: "On hold. Cannot sign in. Hidden from the directory. Content and data are kept.",
  deactivated: "Account closed but kept. Cannot sign in. Hidden from the directory. Can be restored at any time.",
  banned: "Permanently blocked for abuse. Cannot sign in. Hidden from the directory.",
};

type Action = "suspended" | "deactivated" | "banned" | "active";

const ACTIONS: Record<
  Action,
  { title: string; confirm: string; tone: "primary" | "danger"; needsReason: boolean; effects: string[]; done: (n: string) => string }
> = {
  suspended: {
    title: "Put on hold",
    confirm: "Put on hold",
    tone: "danger",
    needsReason: true,
    effects: [
      "They are signed out within about an hour and cannot sign in again.",
      "They disappear from the member directory and search.",
      "Posts, businesses, payments and course progress are all kept.",
      "You can release the hold at any time.",
    ],
    done: (n) => `${n} put on hold`,
  },
  deactivated: {
    title: "Deactivate account",
    confirm: "Deactivate",
    tone: "danger",
    needsReason: true,
    effects: [
      "The account is closed: they cannot sign in and are hidden from the directory.",
      "Nothing is deleted — posts, businesses, payments and progress stay intact.",
      "You can reactivate it at any time.",
    ],
    done: (n) => `${n} deactivated`,
  },
  banned: {
    title: "Ban member",
    confirm: "Ban permanently",
    tone: "danger",
    needsReason: true,
    effects: [
      "For abuse or fraud. They cannot sign in and are hidden everywhere.",
      "Data is kept as evidence. You can still lift the ban later from here.",
    ],
    done: (n) => `${n} banned`,
  },
  active: {
    title: "Restore access",
    confirm: "Restore access",
    tone: "primary",
    needsReason: false,
    effects: ["They can sign in again straight away and reappear in the directory."],
    done: (n) => `${n} restored`,
  },
};

function ActionCard({
  icon,
  title,
  body,
  button,
  danger,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  button: string;
  danger?: boolean;
  disabled?: boolean;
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
        disabled={disabled}
        onClick={onClick}
        className={cn(btn("soft", "sm"), "w-full justify-center disabled:opacity-40", danger && "text-danger")}
      >
        {button}
      </button>
    </div>
  );
}

export function AccountControlTab({
  user,
  view,
  viewLoading,
  businessCount,
  onStatus,
  onDelete,
  onChanged,
}: {
  user: AdminUser;
  view: AdminUserView | null;
  viewLoading: boolean;
  businessCount: number;
  onStatus: (email: string, status: UserStatus, msg: string, reason?: string) => Promise<boolean>;
  onDelete: (email: string, reason: string, confirmEmail: string) => Promise<boolean>;
  onChanged: () => void;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delReason, setDelReason] = useState("");
  const [delEmail, setDelEmail] = useState("");
  const [selfId, setSelfId] = useState<string | null>(null);

  useEffect(() => {
    void supabase?.auth.getUser().then(({ data }) => setSelfId(data.user?.id ?? null));
  }, []);

  const isSelf = !!selfId && selfId === user.id;
  const status = user.status;
  const blocked = status === "suspended" || status === "deactivated" || status === "banned";

  // The most recent status change, from the audit trail the view already loaded.
  const lastChange = view?.activity.find((a) => /^Account (put on hold|deactivated|banned|restored|set to pending)/.test(a.action));

  function open(a: Action) {
    setReason("");
    setAction(a);
  }

  async function runAction() {
    if (!action) return;
    const cfg = ACTIONS[action];
    if (cfg.needsReason && !reason.trim()) return;
    setBusy(true);
    const ok = await onStatus(user.email, action, cfg.done(user.name), reason.trim() || undefined);
    setBusy(false);
    if (ok) {
      setAction(null);
      onChanged();
    }
  }

  async function runDelete() {
    setBusy(true);
    const ok = await onDelete(user.email, delReason.trim(), delEmail.trim());
    setBusy(false);
    if (ok) setDelOpen(false);
  }

  const emailMatches = !!user.email && delEmail.trim().toLowerCase() === user.email.toLowerCase();
  const cfg = action ? ACTIONS[action] : null;

  return (
    <div className="space-y-4">
      <Panel title="Current state" sub="What this member can do right now">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={TONE[status]}>{USER_STATUS_LABEL[status]}</Pill>
          {blocked && (
            <Pill tone="danger">
              <LockIcon className="size-3" /> sign-in blocked
            </Pill>
          )}
        </div>
        <p className="mt-2 text-[13px] text-ink-2">{STATE_COPY[status]}</p>
        {lastChange && (
          <p className="mt-2 rounded-lg bg-card-2 px-3 py-2 text-[12px] text-ink-3">
            <b className="text-ink-2">{lastChange.action}</b>
            {lastChange.reason ? ` — “${lastChange.reason}”` : ""} ·{" "}
            {new Date(lastChange.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
          </p>
        )}
        {isSelf && (
          <p className="mt-2 text-[12px] font-semibold text-warning">This is your own account — it cannot be restricted or deleted here.</p>
        )}
        {!user.id && (
          <p className="mt-2 text-[12px] font-semibold text-warning">This member has no linked account id yet.</p>
        )}
      </Panel>

      <Panel title="Access" sub="Reversible. Nothing is deleted.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {status === "pending" && (
            <ActionCard
              icon={<UserCheck className="size-4 text-success" />}
              title="Approve"
              body="Let this member in and show them in the directory."
              button="Approve member"
              disabled={!user.id}
              onClick={() => open("active")}
            />
          )}
          {blocked && (
            <ActionCard
              icon={<CheckCircle2 className="size-4 text-success" />}
              title="Restore access"
              body={status === "banned" ? "Lift the ban and let them sign in again." : "Release the hold / reactivate the account."}
              button="Restore access"
              disabled={!user.id || isSelf}
              onClick={() => open("active")}
            />
          )}
          {(status === "active" || status === "pending") && (
            <ActionCard
              icon={<Clock className="size-4 text-warning" />}
              title="Put on hold"
              body="Temporary — for a review or a dispute. They cannot sign in until you release it."
              button="Put on hold"
              disabled={!user.id || isSelf}
              onClick={() => open("suspended")}
            />
          )}
          {status !== "deactivated" && status !== "banned" && (
            <ActionCard
              icon={<LockIcon className="size-4 text-ink-3" />}
              title="Deactivate"
              body="Close the account but keep everything. Can be reactivated at any time."
              button="Deactivate account"
              disabled={!user.id || isSelf}
              onClick={() => open("deactivated")}
            />
          )}
          {status !== "banned" && (
            <ActionCard
              icon={<Ban className="size-4 text-danger" />}
              title="Ban"
              body="Permanent block for abuse or fraud. Data is kept as evidence."
              button="Ban member"
              danger
              disabled={!user.id || isSelf}
              onClick={() => open("banned")}
            />
          )}
        </div>
      </Panel>

      <Panel title="Danger zone" sub="Cannot be undone">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl text-[13px] text-ink-2">
            <p className="flex items-center gap-1.5 font-bold text-danger">
              <AlertTriangle className="size-4" /> Delete this member permanently
            </p>
            <p className="mt-1 text-ink-3">
              Removes the sign-in account and profile. Prefer <b className="text-ink-2">Deactivate</b> if there is any
              chance they come back. Businesses are kept (owner cleared) and payment records are kept, unlinked.
            </p>
          </div>
          <button
            type="button"
            disabled={!user.id || isSelf}
            onClick={() => {
              setDelReason("");
              setDelEmail("");
              setDelOpen(true);
            }}
            className={cn(btn("soft", "sm"), "text-danger disabled:opacity-40")}
          >
            <Trash2 className="size-3.5" /> Delete member…
          </button>
        </div>
      </Panel>

      <Modal
        open={!!action}
        onClose={() => !busy && setAction(null)}
        title={cfg ? `${cfg.title} — ${user.name}` : ""}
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
                cfg?.tone === "danger" ? "bg-danger" : "bg-brand",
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
              Reason {cfg?.needsReason ? "(required, saved to the audit log)" : "(optional)"}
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
        title={`Delete ${user.name} permanently?`}
        sub="This cannot be undone."
        footer={
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setDelOpen(false)} className={btn("soft", "md", "flex-1")}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !emailMatches || !delReason.trim()}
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
              <li>The sign-in account and profile are removed and cannot be recovered.</li>
              <li>
                Content tied to the profile — including their{" "}
                {viewLoading ? "posts" : `${view?.counts.posts ?? 0} post${view?.counts.posts === 1 ? "" : "s"}`} — is
                removed with it.
              </li>
              <li>
                {businessCount > 0
                  ? `${businessCount} linked business${businessCount === 1 ? " stays" : "es stay"} listed with no owner.`
                  : "No businesses are linked."}
              </li>
              <li>Payment records are kept, no longer linked to anyone.</li>
            </ul>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">Reason (required, saved to the audit log)</span>
            <textarea rows={2} className="input w-full py-2" value={delReason} onChange={(e) => setDelReason(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-ink-2">
              Type <span className="font-mono text-ink">{user.email}</span> to confirm
            </span>
            <input
              className="input w-full font-mono"
              value={delEmail}
              onChange={(e) => setDelEmail(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}
