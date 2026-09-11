"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle } from "@/components/ui/icons";
import { ConversationList } from "@/components/messages/conversation-list";
import { ChatThread } from "@/components/messages/chat-thread";
import { ChatHeader } from "@/components/messages/chat-header";
import { ChatProfilePanel } from "@/components/messages/chat-profile-panel";
import { RoomPanel } from "@/components/messages/room-panel";
import { useConvMeta } from "@/components/messages/use-conv-meta";
import { confirmDialog } from "@/lib/confirm";
import {
  convPerson,
  removeConversationLocal,
  selectConversation,
  toast,
  useStore,
} from "@/lib/store";
import { isAgentConv } from "@/lib/agent-chat";
import { useUrlParam } from "@/lib/url-state";
import { cn } from "@/lib/utils";

/**
 * Full Messaging workspace — modern glass shell × Messenger density.
 *
 * Grid architecture (never absolute-overlap):
 *   mobile  → list | chat (swap)
 *   lg      → list (340) | thread (1fr)
 *   xl+     → list (340) | thread (1fr) | profile rail (280, collapsible)
 *   <xl     → profile as drawer overlay (only when opened)
 */
export function MessagesScreen() {
  const activeId = useStore((s) => s.activeConvId);
  const conv = useStore((s) => s.conv);
  const threads = useStore((s) => s.threads);
  const [mobileChat, setMobileChat] = useState(false);
  /** Desktop rail open (xl+). */
  // Conversation first: contact details are useful context, not a permanent
  // third column that makes every message harder to read.
  const [profileRailOpen, setProfileRailOpen] = useState(false);
  /** Drawer open on < xl. */
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);

  const activePerson = activeId ? convPerson[activeId] : null;
  const messages = activeId ? (threads[activeId] ?? []) : [];
  const activeMeta = activeId ? conv[activeId] : null;
  /* The profile rail describes a member — trust score, mutuals, shared files.
     An agent has none of that, so the column stays closed for those threads
     rather than rendering a panel full of blanks. */
  const activeIsAgent = isAgentConv(activeId);
  const convMeta = useConvMeta(activeId);
  const roomMeta =
    convMeta && (convMeta.kind === "group" || convMeta.kind === "channel")
      ? convMeta
      : null;

  // Conversations we've already kicked off a history load for, so the hydration
  // effect below never double-fetches a chat the user opened via a click.
  const hydratedRef = useRef<Set<string>>(new Set());

  /* The thread is in the URL, both ways.

     ?c= was already being written by "Message this business" and read by
     nothing, so that button navigated here and opened whatever was last open.
     Selecting a thread now writes it too, which is what makes a chat survive a
     refresh and lets a link point at one.

     Only the id travels. Message content never goes in an address bar. */
  const writeConvUrl = useUrlParam("c", (value) => {
    if (value) selectConversation(value);
  });
  useEffect(() => {
    writeConvUrl(activeId || null);
  }, [activeId, writeConvUrl]);

  // Hydrate the active conversation's messages whenever it is set WITHOUT a
  // click — a persisted activeConvId on reload, a deep-link, or openChat. Those
  // paths set activeConvId but historically never loaded the thread, so
  // threads[activeId] stayed empty and the pane showed "Start the conversation"
  // even when the chat had history. selectConversation() fetches + marks read.
  useEffect(() => {
    if (!activeId) return;
    if (hydratedRef.current.has(activeId)) return;
    hydratedRef.current.add(activeId);
    selectConversation(activeId);
  }, [activeId]);

  // Opening a chat from a profile / elsewhere always surfaces the thread
  // (including phones, where the list is full-screen by default).
  useEffect(() => {
    if (activeId) setMobileChat(true);
  }, [activeId]);

  // Close drawer when switching conversations so it never sticks over a new chat.
  useEffect(() => {
    setProfileDrawerOpen(false);
  }, [activeId]);

  function open(id: string) {
    hydratedRef.current.add(id); // the effect must not re-fetch this click-load
    selectConversation(id);
    setMobileChat(true);
  }

  function toggleProfile() {
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches) {
      setProfileRailOpen((v) => !v);
    } else {
      setProfileDrawerOpen((v) => !v);
    }
  }

  /**
   * Delete a whole conversation.
   *
   * There was no way to do this before — deleteMessageRemote() removes one message
   * and nothing removed a thread, so a chat stayed in the list forever and its
   * media stayed on R2 with it.
   *
   * The confirm copy is explicit that the other person keeps their copy, because
   * server-side this is reference counted: only when the last participant deletes
   * are the messages hard-deleted and their media queued off R2. Telling the user
   * "deleted" when the peer can still read it would be a lie.
   */
  const deleteConv = async (id: string) => {
    const who = convPerson[id]?.name || "this chat";
    const ok = await confirmDialog({
      title: "Delete this chat?",
      detail: who,
      description:
        "It disappears from your inbox along with its photos and files. The other person keeps their own copy until they delete it too.",
      confirmLabel: "Delete chat",
      tone: "danger",
      icon: "trash",
    });
    if (!ok) return;

    const { deleteConversationRemote } = await import("@/lib/chat");
    const res = await deleteConversationRemote(id);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    removeConversationLocal(id);
    toast(
      res.purged
        ? "Chat deleted — messages and media removed."
        : "Chat removed for you. The other person still has their copy.",
      "success",
    );
  };
  return (
    <div
      className={cn(
        /* Full main-column page — edge-to-edge, no embedded card shell */
        "ub-msg-shell flex w-full overflow-hidden",
        /* Top bar h-14; phone also clears fixed bottom tab bar */
        "h-[calc(100dvh-var(--topbar-h,3.5rem)-4.5rem-env(safe-area-inset-bottom,0px))]",
        "lg:h-[calc(100dvh-3.5rem)]",
      )}
    >
      {/* ── Column 1: conversations ───────────────────────────────────── */}
      <div
        className={cn(
          "flex w-full min-w-0 flex-col border-r border-line/40 lg:w-[min(340px,34%)] lg:max-w-[360px] lg:shrink-0",
          mobileChat ? "hidden lg:flex" : "flex",
        )}
      >
        <ConversationList
          activeId={activeId}
          onSelect={open}
          onDelete={deleteConv}
          className="min-h-0 flex-1"
        />
      </div>

      {/* ── Column 2: thread — min-w-0 prevents header identity/icon crush */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col overflow-hidden bg-card",
          mobileChat ? "flex" : "hidden lg:flex",
        )}
      >
        {!activePerson || !activeId ? (
          <EmptyThread />
        ) : (
          <>
            <ChatHeader
              person={activePerson}
              convId={activeId}
              online={!!activeMeta?.online}
              profileOpen={profileRailOpen || profileDrawerOpen}
              onToggleProfile={toggleProfile}
              onBack={() => setMobileChat(false)}
            />
            <ChatThread
              convId={activeId}
              messages={messages}
              className="min-h-0 min-w-0 flex-1"
            />
          </>
        )}
      </div>

      {/* ── Column 3: details rail (xl only) — sibling column, never overlays header.
             A room gets its own panel: members, roles and how each of them got
             here. A trust score and a shared-files list describe a person, and
             answer none of the questions a group raises. */}
      {roomMeta && profileRailOpen && (
        <div className="hidden h-full min-h-0 shrink-0 xl:flex">
          <RoomPanel meta={roomMeta} mode="rail" onClose={() => setProfileRailOpen(false)} />
        </div>
      )}
      {roomMeta && profileDrawerOpen && (
        <RoomPanel meta={roomMeta} mode="drawer" onClose={() => setProfileDrawerOpen(false)} />
      )}

      {!roomMeta && activePerson && profileRailOpen && !activeIsAgent && (
        <div className="hidden h-full min-h-0 shrink-0 xl:flex">
          <ChatProfilePanel
            person={activePerson}
            online={!!activeMeta?.online}
            conversationId={activeId}
            mode="rail"
            onClose={() => setProfileRailOpen(false)}
          />
        </div>
      )}

      {/* ── Profile drawer (< xl) — full-height sheet, not header overlay ── */}
      {!roomMeta && activePerson && profileDrawerOpen && !activeIsAgent && (
        <ChatProfilePanel
          person={activePerson}
          online={!!activeMeta?.online}
          conversationId={activeId}
          mode="drawer"
          onClose={() => setProfileDrawerOpen(false)}
        />
      )}
    </div>
  );
}

function EmptyThread() {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-3 bg-bg/35 p-8 text-center">
      <span className="mb-1 flex size-14 items-center justify-center rounded-2xl border border-line bg-card text-msg">
        <MessageCircle className="size-8" strokeWidth={1.6} />
      </span>
      <div className="space-y-1.5">
        <p className="text-[17px] font-bold tracking-tight text-ink">Choose a conversation</p>
        <p className="mx-auto max-w-[18rem] text-[13px] leading-relaxed text-ink-3">
          Select a person from your inbox to continue the conversation.
        </p>
      </div>
    </div>
  );
}
