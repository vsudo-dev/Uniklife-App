"use client";

/**
 * Everything about a group or channel that is not the messages themselves.
 *
 * A member's real questions about a room are: what is this, who else is here,
 * why am I here, and how do I leave. All four are answerable from the schema —
 * `join_source` in particular exists so that "how did I end up in this group"
 * always has an answer — so all four are answered here rather than left to be
 * guessed at.
 *
 * Every write goes through the 0173 RPCs, which re-check permission in the
 * database. The admin-only controls below are for the person, not the system.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellOff,
  Crown,
  Loader2,
  LogOut,
  Megaphone,
  MoreHorizontal,
  Search,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { KindPill, ProgrammeBadge, RoleBadge } from "@/components/messages/room-bits";
import { confirmDialog } from "@/lib/confirm";
import {
  addConversationMembers,
  joinSourceLabel,
  leaveConversation,
  loadConversationMembers,
  patchConvMeta,
  removeConversationMember,
  searchPeople,
  setConversationMuted,
  setConversationRole,
  type ConvMember,
  type ConvMeta,
  type ConvRole,
} from "@/lib/chat";
import { profilePath } from "@/lib/profiles";
import { removeConversationLocal, toast } from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  meta: ConvMeta;
  onClose?: () => void;
  /** rail → column inside the messages grid; drawer → sheet; inline → fill parent. */
  mode?: "rail" | "drawer" | "inline";
};

/** Mute for a week. Long enough to be worth doing, short enough to forgive. */
const MUTE_DAYS = 7;

/** Members fetched per page in the room panel. */
const MEMBER_PAGE = 50;

export function RoomPanel({ meta, onClose, mode = "rail" }: Props) {
  const [members, setMembers] = useState<ConvMember[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadConversationMembers(meta.id, MEMBER_PAGE);
    setMembers(res.members);
    setTotal(res.total);
    setLoading(false);
    if (res.error) toast(res.error, "danger");
    /* Keep the header's "N members" on the same number as this list. */
    else patchConvMeta(meta.id, { memberCount: res.total });
  }, [meta.id]);

  /* A broadcast channel can hold thousands — page through them, never load all. */
  async function loadMore() {
    setLoadingMore(true);
    const res = await loadConversationMembers(meta.id, MEMBER_PAGE, members.length);
    setLoadingMore(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    setTotal(res.total);
    setMembers((prev) => {
      const seen = new Set(prev.map((m) => m.userId));
      return [...prev, ...res.members.filter((m) => !seen.has(m.userId))];
    });
  }

  useEffect(() => {
    void load();
  }, [load]);

  const muted = !!meta.mutedUntil && new Date(meta.mutedUntil).getTime() > Date.now();
  const isChannel = meta.kind === "channel";

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.handle || "").toLowerCase().includes(q) ||
        (m.company || "").toLowerCase().includes(q),
    );
  }, [members, query]);

  async function toggleMute() {
    const until = muted
      ? null
      : new Date(Date.now() + MUTE_DAYS * 86_400_000).toISOString();
    const res = await setConversationMuted(meta.id, until);
    if (!res.ok) {
      toast(res.error || "Could not change notifications", "danger");
      return;
    }
    toast(muted ? "Notifications back on" : `Muted for ${MUTE_DAYS} days`, "info");
  }

  async function leave() {
    const ok = await confirmDialog({
      title: isChannel ? "Leave this channel?" : "Leave this group?",
      detail: meta.title,
      description: isChannel
        ? "You will stop receiving its announcements. An admin can add you back."
        : "You will stop receiving its messages. Everything you have already sent stays in the group.",
      confirmLabel: "Leave",
      tone: "danger",
    });
    if (!ok) return;
    const res = await leaveConversation(meta.id);
    if (!res.ok) {
      toast(res.error || "Could not leave", "danger");
      return;
    }
    removeConversationLocal(meta.id);
    toast(`You left ${meta.title}`, "success");
    onClose?.();
  }

  async function remove(member: ConvMember) {
    const ok = await confirmDialog({
      title: "Remove from this conversation?",
      detail: member.name,
      description:
        "They stop seeing new messages. What they have already posted stays where it is.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    const res = await removeConversationMember(meta.id, member.userId);
    if (!res.ok) {
      toast(res.error || "Could not remove them", "danger");
      return;
    }
    toast(`${member.name} was removed`, "success");
    void load();
  }

  async function changeRole(member: ConvMember, role: ConvRole) {
    const res = await setConversationRole(meta.id, member.userId, role);
    if (!res.ok) {
      toast(res.error || "Could not change their role", "danger");
      return;
    }
    toast(
      role === "member" ? `${member.name} is now a member` : `${member.name} is now an ${role}`,
      "success",
    );
    void load();
  }

  const body = (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-line/80 px-4 py-3">
        <p className="text-[10.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">
          {isChannel ? "Channel details" : "Group details"}
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="inline-flex size-8 items-center justify-center rounded-[10px] text-ink-2 transition hover:bg-card-2 hover:text-ink"
          >
            <X className="size-4" strokeWidth={2} />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="flex flex-col items-center px-5 pt-6 pb-4 text-center">
          <Avatar name={meta.title} src={meta.avatarUrl || undefined} size={76} seed={meta.id} />
          <h2 className="mt-3.5 max-w-full truncate px-2 text-[15px] font-bold tracking-tight">
            {meta.title}
          </h2>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            <KindPill kind={meta.kind} />
            {meta.programme ? <ProgrammeBadge programme={meta.programme} /> : null}
            <RoleBadge role={meta.myRole} />
          </div>
          {meta.description ? (
            <p className="mt-2.5 px-2 text-[12px] leading-relaxed text-ink-3">
              {meta.description}
            </p>
          ) : null}
          {/* Why the composer looks the way it does, said once more where a
              member goes looking for an explanation. */}
          {isChannel ? (
            <p className="mt-2.5 flex items-center gap-1.5 rounded-full bg-events/10 px-2.5 py-1 text-[11px] font-semibold text-events">
              <Megaphone className="size-3" strokeWidth={2.2} />
              {meta.canPost ? "You can post here" : "Only admins can post"}
            </p>
          ) : null}
          {/* Programme and community groups are not something you were dropped
              into by accident, and saying so beats leaving it a mystery. */}
          {meta.joinSource !== "direct" ? (
            <p className="mt-2 text-[11px] text-ink-3">
              {joinSourceLabel(meta.joinSource)}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2 px-4 pb-4">
          <button type="button" onClick={() => void toggleMute()} className={btn("outline", "sm", "flex-1")}>
            {muted ? <Bell className="size-3.5" /> : <BellOff className="size-3.5" />}
            {muted ? "Unmute" : "Mute"}
          </button>
          {meta.canManage ? (
            <button type="button" onClick={() => setAddOpen(true)} className={btn("outline", "sm", "flex-1")}>
              <UserPlus className="size-3.5" /> Add people
            </button>
          ) : null}
          <button type="button" onClick={() => void leave()} className={btn("outline", "sm", "flex-1 text-danger")}>
            <LogOut className="size-3.5" /> Leave
          </button>
        </div>

        <section className="border-t border-line/80 px-4 py-3.5">
          <h3 className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-ink-3 uppercase">
            <Users className="size-3" strokeWidth={2.2} aria-hidden />
            {total.toLocaleString("en-IN")} member{total === 1 ? "" : "s"}
            {meta.memberLimit ? ` · limit ${meta.memberLimit}` : ""}
          </h3>

          {members.length > 8 ? (
            <div className="relative mb-2">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3"
                aria-hidden
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a member"
                aria-label="Find a member"
                className="input input-search-sm min-h-9 w-full rounded-lg border-line bg-card !pl-8 text-[12.5px] shadow-none"
              />
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-ink-3">
              <Loader2 className="size-4 animate-spin" />
              <span className="text-[12px]">Loading members…</span>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {shown.map((m) => (
                <MemberRow
                  key={m.userId}
                  member={m}
                  canManage={meta.canManage}
                  onRemove={() => void remove(m)}
                  onRole={(role) => void changeRole(m, role)}
                />
              ))}
              {shown.length === 0 ? (
                <li className="py-6 text-center text-[12px] text-ink-3">No one matches that.</li>
              ) : null}
              {total > members.length ? (
                <li className="pt-2 text-center">
                  <p className="text-[11px] text-ink-3">
                    Showing {members.length.toLocaleString("en-IN")} of{" "}
                    {total.toLocaleString("en-IN")}
                    {query.trim() ? " (search covers loaded members)" : ""}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={loadingMore}
                    className={btn("outline", "sm", "mt-2")}
                  >
                    {loadingMore ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    Load more
                  </button>
                </li>
              ) : null}
            </ul>
          )}
        </section>
      </div>

      <AddMembersDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        conversationId={meta.id}
        existing={members.map((m) => m.userId)}
        onAdded={() => void load()}
      />
    </>
  );

  if (mode === "drawer") {
    return (
      <div
        className="fixed inset-0 z-40 flex justify-end xl:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Conversation details"
      >
        <button
          type="button"
          aria-label="Close details"
          className="absolute inset-0 bg-overlay/60 backdrop-blur-[2px]"
          onClick={onClose}
        />
        <aside
          className={cn(
            "ub-msg-rail relative flex h-full w-full max-w-[320px] flex-col border-l border-line shadow-lift",
            "animate-[rise_0.16s_var(--ease-emphasized)_both]",
          )}
        >
          {body}
        </aside>
      </div>
    );
  }

  if (mode === "inline") {
    return (
      <aside
        className="ub-msg-rail flex h-full min-h-0 w-full flex-col bg-card"
        role="dialog"
        aria-label="Conversation details"
      >
        {body}
      </aside>
    );
  }

  return (
    <aside className="ub-msg-rail flex h-full min-h-0 w-[280px] shrink-0 flex-col border-l border-line/80">
      {body}
    </aside>
  );
}

function MemberRow({
  member,
  canManage,
  onRemove,
  onRole,
}: {
  member: ConvMember;
  canManage: boolean;
  onRemove: () => void;
  onRole: (role: ConvRole) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const reason = joinSourceLabel(member.joinSource, member.addedByName);
  /* Nobody may act on themselves here — leaving is its own button with its own
     wording, and an owner removing themselves would strand the room. */
  const actionable = canManage && !member.isMe;

  return (
    <li className="group/member relative flex items-center gap-2.5 rounded-[10px] px-1.5 py-1.5 transition hover:bg-card-2/60">
      <Avatar name={member.name} src={member.avatarUrl} size={32} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1 text-[12.5px] font-semibold text-ink">
          <Link
            href={profilePath({ id: member.userId, handle: member.handle, name: member.name })}
            className="truncate hover:text-brand"
          >
            {member.name}
          </Link>
          {member.verified && <Verified className="size-3 shrink-0" />}
          {member.isMe ? <span className="shrink-0 text-[10px] text-ink-3">(you)</span> : null}
          <RoleBadge role={member.role} />
        </p>
        <p className="truncate text-[10.5px] text-ink-3">
          {reason || member.company || (member.handle ? `@${member.handle}` : "")}
        </p>
      </div>

      {actionable ? (
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={`Manage ${member.name}`}
            className={cn(
              "flex size-7 items-center justify-center rounded-full text-ink-3 transition hover:bg-card-2 hover:text-ink",
              "opacity-0 group-hover/member:opacity-100 focus-visible:opacity-100 max-sm:opacity-100",
              menuOpen && "opacity-100",
            )}
          >
            <MoreHorizontal className="size-3.5" strokeWidth={2} />
          </button>
          {menuOpen ? (
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-20 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div
                role="menu"
                className="absolute top-full right-0 z-30 mt-1 w-52 overflow-hidden rounded-[12px] border border-line bg-card py-1 shadow-lift"
              >
                {member.role !== "admin" ? (
                  <MenuRow
                    label="Make admin"
                    icon={<ShieldCheck className="size-3.5" strokeWidth={2} />}
                    onClick={() => {
                      setMenuOpen(false);
                      onRole("admin");
                    }}
                  />
                ) : null}
                {member.role !== "owner" ? (
                  <MenuRow
                    label="Make owner"
                    icon={<Crown className="size-3.5" strokeWidth={2} />}
                    onClick={() => {
                      setMenuOpen(false);
                      onRole("owner");
                    }}
                  />
                ) : null}
                {member.role !== "member" ? (
                  <MenuRow
                    label="Make an ordinary member"
                    icon={<Users className="size-3.5" strokeWidth={2} />}
                    onClick={() => {
                      setMenuOpen(false);
                      onRole("member");
                    }}
                  />
                ) : null}
                <MenuRow
                  label="Remove from conversation"
                  tone="danger"
                  icon={<UserMinus className="size-3.5" strokeWidth={2} />}
                  onClick={() => {
                    setMenuOpen(false);
                    onRemove();
                  }}
                />
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function MenuRow({
  label,
  icon,
  onClick,
  tone,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: "danger";
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-medium transition hover:bg-card-2",
        tone === "danger" ? "text-danger" : "text-ink",
      )}
    >
      <span className="shrink-0 text-ink-3">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

/** Pick people and add them. Admin-only — 0173 refuses anybody else. */
export function AddMembersDialog({
  open,
  onClose,
  conversationId,
  existing,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  existing: string[];
  onAdded: () => void;
}) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Awaited<ReturnType<typeof searchPeople>>>([]);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setQ("");
      setPicked({});
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      void searchPeople(q, { exclude: existing }).then(setRows);
    }, 250);
    return () => clearTimeout(t);
    // `existing` is a fresh array each render; its contents are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, open, existing.length]);

  const ids = Object.keys(picked);

  async function submit() {
    if (!ids.length || busy) return;
    setBusy(true);
    const res = await addConversationMembers(conversationId, ids, "admin");
    setBusy(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    toast(
      res.full
        ? `Added ${res.added} — the conversation is now full`
        : `Added ${res.added} ${res.added === 1 ? "person" : "people"}`,
      "success",
    );
    onAdded();
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title="Add people" sub="They will see everything posted from now on">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people by name or @handle…"
            aria-label="Search people"
            className="input h-11 w-full !pl-10"
          />
        </div>

        {ids.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {ids.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  setPicked((p) => {
                    const next = { ...p };
                    delete next[id];
                    return next;
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-[11.5px] font-semibold text-brand"
              >
                {picked[id]}
                <X className="size-3" strokeWidth={2.4} />
              </button>
            ))}
          </div>
        ) : null}

        <ul className="max-h-[40vh] space-y-1 overflow-y-auto">
          {rows.map((p) => {
            const on = !!picked[p.id];
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() =>
                    setPicked((prev) => {
                      const next = { ...prev };
                      if (on) delete next[p.id];
                      else next[p.id] = p.name;
                      return next;
                    })
                  }
                  aria-pressed={on}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition",
                    on ? "bg-brand/[0.08]" : "hover:bg-card-2",
                  )}
                >
                  <Avatar name={p.name} src={p.avatarUrl} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-bold">{p.name}</span>
                    <span className="block truncate text-[11px] text-ink-3">
                      {[p.company, p.city].filter(Boolean).join(" · ") ||
                        (p.handle ? `@${p.handle}` : "Member")}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {rows.length === 0 ? (
            <li className="py-8 text-center text-[12.5px] text-ink-3">
              {q.trim() ? "No one matches that search." : "No people to show yet."}
            </li>
          ) : null}
        </ul>

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("outline", "sm")}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!ids.length || busy}
            className={btn("primary", "sm")}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
            Add {ids.length || ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}
