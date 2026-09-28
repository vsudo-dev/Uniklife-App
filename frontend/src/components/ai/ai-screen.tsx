"use client";

/**
 * Unik AI — a proper assistant surface.
 *
 * Shaped after the tools people already use for this (ChatGPT, Claude): a
 * conversation that fills the screen, history in a rail beside it, and one
 * composer pinned to the bottom that never moves. What it is NOT any more is a
 * marketing hero with a search box under it — that layout put the answer below
 * the fold and made every question feel like a fresh start.
 *
 * Three things worth knowing about the implementation:
 *
 * · History is not read on page load. The rail fetches the first time it is
 *   opened and is served from cache after that (see @/lib/ai-history).
 * · Conversations continue. The gateway hands back a thread_id and it is sent
 *   with the next turn, so a chat is one thread rather than a pile of
 *   one-message threads.
 * · Thirty days is the horizon, enforced by a nightly database sweep
 *   (migration 0116) — the UI says so where someone can act on it.
 *
 * Every launchpad module, agent and suggested prompt from the previous screen
 * is still here; they now open the composer with that prompt instead of firing
 * blind.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { LucideIcon } from "@/components/ui/icons";
import {
  ArrowRight,
  Check,
  Copy,
  Gauge,
  Handshake,
  History,
  Lightbulb,
  Loader2,
  Megaphone,
  MessageSquarePlus,
  PenLine,
  Pencil,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Target,
  Trash2,
  TrendingUp,
  UserCog,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { MarkdownView } from "@/components/ai/markdown-view";
import { AiRefs } from "@/components/ai/ai-refs";
import { UnikAiBadge } from "@/components/ai/unik-ai-mark";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import {
  AI_HISTORY_DAYS,
  deleteAiThread,
  historyBucket,
  invalidateAiHistory,
  listAiPersonas,
  listAiThreads,
  loadAiThread,
  renameAiThread,
  streamAiAnswer,
  type AiPersona,
  type AiRef,
  type AiThread,
} from "@/lib/ai-history";
import { copyTextToClipboard } from "@/lib/posts";
import { supabase } from "@/lib/supabase/client";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Msg = { id: number; role: "user" | "ai"; text: string; refs?: AiRef[] };

const MODULES: { title: string; desc: string; icon: LucideIcon; cls: string; prompt: string }[] = [
  { title: "Business Advisor", desc: "SWOT, pricing, expansion", icon: TrendingUp, cls: "bg-analytics/10 text-analytics", prompt: "Give me a quick SWOT of my business" },
  { title: "Lead Generator", desc: "Buyers matching your catalogue", icon: Target, cls: "bg-market/10 text-market", prompt: "Find buyers matching my product catalogue" },
  { title: "Profile Optimizer", desc: "Lift trust & discoverability", icon: UserCog, cls: "bg-brand/10 text-brand", prompt: "How do I improve my trust score and profile?" },
  { title: "Business Health", desc: "Weekly pulse & fixes", icon: Gauge, cls: "bg-community/10 text-community", prompt: "Give me my business health score and what to fix" },
  { title: "Content Generator", desc: "Posts in your tone", icon: PenLine, cls: "bg-events/10 text-events", prompt: "Write a launch post for my new packaging line" },
  { title: "Idea Validator", desc: "Stress-test a move", icon: Lightbulb, cls: "bg-gold/10 text-gold", prompt: "Validate the idea of recycled PET packaging for exports" },
];

/* Solid platform tones (navy, gold, teal, violet) with white icons: each pair
   clears WCAG-AA 4.5:1, and the four read as clearly distinct at a glance. */
const AGENTS: { name: string; desc: string; icon: LucideIcon; cls: string; prompt: string }[] = [
  { name: "Sales Agent", desc: "Qualify leads & draft follow-ups", icon: Handshake, cls: "bg-[#1E3A8A] text-white", prompt: "Act as my Sales Agent — qualify my open leads and draft follow-ups" },
  { name: "Marketing Agent", desc: "Plan campaigns & content", icon: Megaphone, cls: "bg-[#B45309] text-white", prompt: "Act as my Marketing Agent — plan this week's content calendar" },
  { name: "Research Agent", desc: "Market & competitor scans", icon: Search, cls: "bg-[#0F766E] text-white", prompt: "Act as my Research Agent — scan competitors in Surat textiles" },
  { name: "Growth Agent", desc: "90-day growth roadmap", icon: Rocket, cls: "bg-[#6D28D9] text-white", prompt: "Act as my Growth Agent — build a 90-day export growth plan" },
];

/** Accent tokens a persona row may claim, mapped to the platform's palette. */
const ACCENT_CLS: Record<string, string> = {
  ai: "bg-ai/12 text-ai",
  brand: "bg-brand/12 text-brand",
  gold: "bg-gold/15 text-gold",
  market: "bg-market/12 text-market",
  events: "bg-events/12 text-events",
  community: "bg-community/12 text-community",
  learn: "bg-learn/12 text-learn",
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

const PROMPTS = [
  "Which products should I push this quarter?",
  "Find GST-verified brass suppliers near Rajkot",
  "Write a festive offer post for my store",
  "How do I improve cash flow this month?",
  "Compare me to competitors in Surat textiles",
];

/**
 * Progress while the model works.
 *
 * The gateway answers in one shot — there is no token stream to measure — so a
 * percentage here would be a lie if it claimed to track generation. What it
 * does track is elapsed time against how long these calls actually take,
 * easing toward 90% and never pretending to finish: the number stops climbing
 * until the real answer lands. That is honest, and it answers the only
 * question someone staring at a spinner has — is this still going?
 */
function useAskProgress(active: boolean) {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    if (!active) {
      setPct(0);
      return;
    }
    const started = Date.now();
    setPct(4);
    const id = window.setInterval(() => {
      const elapsed = (Date.now() - started) / 1000;
      // ~8s to reach 90%, then holds.
      const next = Math.min(90, 90 * (1 - Math.exp(-elapsed / 3.2)));
      setPct(Math.max(4, Math.round(next)));
    }, 120);
    return () => window.clearInterval(id);
  }, [active]);
  return pct;
}

export function AiScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [threads, setThreads] = useState<AiThread[] | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  /** Tokens arriving right now, before they become a finished message. */
  const [live, setLive] = useState("");
  const [streaming, setStreaming] = useState(false);
  /**
   * The named agent this conversation is with, if any.
   *
   * Held for the whole thread rather than the first turn: a persona that
   * answers in character once and reverts to the house assistant on the next
   * message is worse than no persona at all.
   */
  const [agent, setAgent] = useState<AiPersona | null>(null);
  const [personas, setPersonas] = useState<AiPersona[]>([]);
  const idRef = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);
  const progress = useAskProgress(thinking);

  useEffect(() => {
    mounted.current = true;
    void listAiPersonas().then((rows) => {
      if (mounted.current) setPersonas(rows);
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * A question carried in from somewhere else — /ai?q=…
   *
   * The directory assistant offers "Ask Unik AI a full question" for anything
   * conversational, and it links here with the sentence attached. Without this
   * the parameter was simply dropped: you arrived at an empty chat, having just
   * typed your question, and had to type it again. From the panel that reads as
   * the link doing nothing at all — which for an audience already wary of AI is
   * worse than not offering it.
   *
   * It SENDS rather than just filling the box. Someone who wrote a question and
   * pressed a link asking to have it answered has already made that decision;
   * making them press again is ceremony.
   *
   * Guarded by a ref so a re-render cannot re-ask, and the parameter is stripped
   * afterwards so a refresh or a back-navigation does not replay it.
   */
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current) return;
    const q = searchParams.get("q")?.trim();
    if (!q) return;
    seeded.current = true;
    router.replace("/ai", { scroll: false });
    void send(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  /** Start a conversation with a named agent — opens on their greeting. */
  function startAgent(p: AiPersona) {
    setAgent(p);
    setThreadId(null);
    setMessages(
      p.greeting ? [{ id: idRef.current++, role: "ai", text: p.greeting }] : [],
    );
    setHistoryOpen(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  /* A plain read of what the account carries — the same facts the gateway
     sends the model, shown so nobody has to guess why an answer was specific
     or general. */
  const knows = useMemo(() => {
    const out: string[] = [];
    if (business.name) out.push(business.name);
    if (business.category) out.push(business.category);
    else if (profile.role) out.push(profile.role);
    if (profile.city) out.push(profile.city);
    /* The catalogue item count stood here. It read the store's `products`
       slice, which went with the marketplace in 0151 — the catalogue lives in
       `catalogue_items` now and is fetched by the business page, not held in
       the store, so this line would have counted an empty array forever. */
    if (profile.trust != null) out.push(`Trust ${profile.trust}`);
    return out.slice(0, 6);
  }, [
    business.name,
    business.category,
    profile.role,
    profile.city,
    profile.trust,
  ]);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() =>
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }),
    );
  }, []);

  /* Composer grows with the message, to a point — the same behaviour every
     chat tool has, and the reason Shift+Enter is usable at all. */
  function autosize() {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 176)}px`;
  }
  useEffect(autosize, [input]);

  async function openHistory() {
    setHistoryOpen(true);
    if (threads) return;
    const rows = await listAiThreads();
    if (mounted.current) setThreads(rows);
  }

  async function openThread(id: string) {
    setOpeningId(id);
    const rows = await loadAiThread(id);
    if (!mounted.current) return;
    setOpeningId(null);
    setThreadId(id);
    /* Resume in the voice the chat was held in. Without this, a conversation
       full of Venu's replies would answer the next question as Unik AI. */
    const saved = threads?.find((t) => t.id === id)?.agent ?? null;
    setAgent(saved ? (personas.find((p) => p.key === saved) ?? null) : null);
    setMessages(
      rows.map((r) => ({
        id: idRef.current++,
        role: (r.role === "user" ? "user" : "ai") as Msg["role"],
        text: r.content,
      })),
    );
    setHistoryOpen(false);
    scrollToEnd();
  }

  function newChat() {
    setMessages([]);
    setAgent(null);
    setThreadId(null);
    setInput("");
    setHistoryOpen(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function removeThread(id: string) {
    const ok = await confirmDialog({
      title: "Delete this conversation?",
      description: "It is removed from your history straight away. This can't be undone.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    const done = await deleteAiThread(id);
    if (!done) {
      toast("Could not delete that conversation", "danger");
      return;
    }
    setThreads((t) => (t ? t.filter((x) => x.id !== id) : t));
    if (threadId === id) newChat();
    toast("Conversation deleted", "success");
  }

  async function rename(id: string, current: string) {
    const next = window.prompt("Rename conversation", current);
    if (next === null) return;
    const ok = await renameAiThread(id, next);
    if (!ok) {
      toast("Could not rename that conversation", "danger");
      return;
    }
    setThreads((t) => (t ? t.map((x) => (x.id === id ? { ...x, title: next.trim() } : x)) : t));
  }

  async function send(text: string) {
    const t = text.trim();
    if (!t || thinking) return;
    setMessages((m) => [...m, { id: idRef.current++, role: "user", text: t }]);
    setInput("");
    setThinking(true);
    setLive("");
    scrollToEnd();

    let failure: string | null = null;

    /* Streamed first: the answer appears as it is written, the way it does in
       every assistant people already use. Falls through to the buffered call
       below if the provider will not stream. */
    try {
      let firstToken = true;
      const { text: answer, threadId: nextThread, refs } = await streamAiAnswer({
        prompt: t,
        threadId,
        agent: agent?.key ?? null,
        onDelta: (delta) => {
          if (!mounted.current) return;
          if (firstToken) {
            firstToken = false;
            setStreaming(true);
          }
          setLive((prev) => prev + delta);
          scrollToEnd();
        },
      });
      if (!mounted.current) return;
      setMessages((m) => [...m, { id: idRef.current++, role: "ai", text: answer, refs }]);
      if (nextThread && nextThread !== threadId) {
        setThreadId(nextThread);
        setThreads(null);
      }
      setLive("");
      setStreaming(false);
      setThinking(false);
      scrollToEnd();
      return;
    } catch (e) {
      failure = e instanceof Error ? e.message : null;
      if (mounted.current) {
        setLive("");
        setStreaming(false);
      }
    }

    /* The gateway grounds every answer in this member's own account data
       (ai_member_context) before it reaches the model — nothing to send from
       here beyond the question and which thread it belongs to. */
    if (supabase) {
      try {
        const { data, error } = await supabase.functions.invoke("ai-gateway", {
          body: {
            prompt: t,
            user_id: authUser?.id,
            thread_id: threadId,
            agent: agent?.key ?? null,
            source: "unik-ai",
          },
        });
        if (!mounted.current) return;
        if (!error && data?.text) {
          setMessages((m) => [
            ...m,
            {
              id: idRef.current++,
              role: "ai",
              text: String(data.text),
              refs: Array.isArray(data.refs) ? (data.refs as AiRef[]) : undefined,
            },
          ]);
          if (typeof data.thread_id === "string" && data.thread_id) {
            if (data.thread_id !== threadId) invalidateAiHistory();
            setThreadId(data.thread_id);
            setThreads(null);
          }
          setThinking(false);
          scrollToEnd();
          return;
        }
        failure = error?.message || (data as { error?: string } | null)?.error || null;
      } catch (e) {
        failure = e instanceof Error ? e.message : null;
      }
    }

    /*
      No canned answer here, on purpose. This used to fall back to a local
      script that replied with invented specifics to members who sell nothing
      of the sort. When the real model cannot be reached, say that.
    */
    if (!mounted.current) return;
    setMessages((m) => [
      ...m,
      {
        id: idRef.current++,
        role: "ai",
        text:
          failure && /credit|limit|upgrade|402/i.test(failure)
            ? failure
            : "I couldn't reach the model just now, so I won't guess at your numbers. Try again in a moment.",
      },
    ]);
    setThinking(false);
    scrollToEnd();
  }

  async function copyMessage(m: Msg) {
    // The raw Markdown, not the rendered text — it pastes into a doc intact.
    const ok = await copyTextToClipboard(m.text);
    if (!ok) {
      toast("Could not copy", "danger");
      return;
    }
    setCopiedId(m.id);
    window.setTimeout(() => setCopiedId(null), 1500);
  }

  /** Re-ask the last question — the answer is not deterministic, so this is a retry. */
  function regenerate() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser || thinking) return;
    setMessages((m) => {
      const idx = m.map((x) => x.id).lastIndexOf(lastUser.id);
      return idx >= 0 ? m.slice(0, idx) : m;
    });
    void send(lastUser.text);
  }

  const started = messages.length > 0 || thinking;
  const grouped = useMemo(() => {
    const map = new Map<string, AiThread[]>();
    for (const t of threads ?? []) {
      const key = historyBucket(t.createdAt);
      const arr = map.get(key);
      if (arr) arr.push(t);
      else map.set(key, [t]);
    }
    const order = ["Today", "Yesterday", "Previous 7 days", "Previous 30 days"];
    return order.filter((k) => map.has(k)).map((k) => ({ label: k, items: map.get(k)! }));
  }, [threads]);

  return (
    /* Full-bleed, flush panels: the page fills the column between the app nav
       and the window edge, and the rail meets the conversation on a single
       hairline instead of floating as a second card. */
    <div
      className={cn(
        "flex w-full overflow-hidden bg-card",
        "h-[calc(100dvh-3.5rem-4.5rem-env(safe-area-inset-bottom,0px))]",
        "lg:h-[calc(100dvh-3.5rem)]",
      )}
    >
      {/* ── History + agents rail ───────────────────────────────────────── */}
      <aside
        className={cn(
          "flex w-[16.5rem] shrink-0 flex-col border-r border-line bg-card-2/25",
          historyOpen ? "flex" : "hidden lg:flex",
        )}
        aria-label="Conversation history"
      >
        <div className="flex items-center gap-2 p-2.5">
          <button type="button" onClick={newChat} className={cn(btn("soft", "sm"), "flex-1")}>
            <MessageSquarePlus className="size-3.5" /> New chat
          </button>
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            className="flex size-9 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink lg:hidden"
            aria-label="Close history"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Named agents sit above the task shortcuts and are shaped like
            people, not tiles: a mark, a name, a line about them. Tapping one
            opens a conversation WITH them — their voice holds for every turn —
            which is a different thing from the four buttons below, and the UI
            should not pretend otherwise. */}
        {personas.length > 0 && (
          <div className="px-2.5 pb-2">
            <p className="px-0.5 pb-1.5 text-[10px] font-bold tracking-[0.12em] text-ink-3 uppercase">
              Talk to
            </p>
            <div className="flex flex-col gap-1">
              {personas.map((p) => {
                const active = agent?.key === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => startAgent(p)}
                    disabled={thinking}
                    title={p.tagline}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border p-1.5 text-left transition",
                      "disabled:opacity-50",
                      active
                        ? "border-ai/40 bg-ai/5"
                        : "border-line bg-card hover:border-ai/30 hover:shadow-soft",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-black",
                        ACCENT_CLS[p.accent] ?? ACCENT_CLS.ai,
                      )}
                    >
                      {initials(p.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] font-bold text-ink">
                        {p.name}
                      </span>
                      <span className="block truncate text-[10px] text-ink-3">{p.tagline}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Agents live in the rail, not the empty state: they are a way to
            start any conversation, so they should still be one click away
            once a chat is underway — and the rail had the room. */}
        <div className="px-2.5 pb-2">
          <p className="px-0.5 pb-1.5 text-[10px] font-bold tracking-[0.12em] text-ink-3 uppercase">
            AI agents
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {AGENTS.map((a) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.name}
                  type="button"
                  onClick={() => void send(a.prompt)}
                  disabled={thinking}
                  title={a.desc}
                  className={cn(
                    "flex flex-col items-start gap-1.5 rounded-xl border border-line bg-card p-2 text-left",
                    "transition hover:border-ai/30 hover:shadow-soft disabled:opacity-50",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-9 items-center justify-center rounded-xl shadow-xs",
                      a.cls,
                    )}
                  >
                    <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />
                  </span>
                  <span className="w-full truncate text-[11px] font-bold text-ink">
                    {a.name.replace(" Agent", "")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="scroll-panel min-h-0 flex-1 overflow-y-auto border-t border-line p-1.5">
          {threads === null ? (
            <button
              type="button"
              onClick={() => void openHistory()}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-semibold text-ink-3 transition hover:bg-card-2 hover:text-ink"
            >
              <History className="size-3.5" /> Load recent chats
            </button>
          ) : threads.length === 0 ? (
            <p className="px-2.5 py-3 text-[12px] leading-relaxed text-ink-3">
              No conversations yet. Ask something and it will be saved here.
            </p>
          ) : (
            grouped.map((g) => (
              <div key={g.label} className="mb-1">
                <p className="px-2.5 pt-2 pb-1 text-[10px] font-bold tracking-[0.12em] text-ink-3 uppercase">
                  {g.label}
                </p>
                {g.items.map((t) => (
                  <div key={t.id} className="group/thread relative">
                    <button
                      type="button"
                      onClick={() => void openThread(t.id)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-xl py-2 pr-14 pl-2.5 text-left text-[12.5px] transition",
                        threadId === t.id
                          ? "bg-ai/10 font-semibold text-ink ring-1 ring-ai/20"
                          : "text-ink-2 hover:bg-card-2 hover:text-ink",
                      )}
                    >
                      {openingId === t.id ? (
                        <Loader2 className="size-3.5 shrink-0 animate-spin text-ai" />
                      ) : null}
                      <span className="truncate">{t.title}</span>
                    </button>
                    <span className="absolute top-1/2 right-1 flex -translate-y-1/2 gap-0.5 opacity-0 transition group-hover/thread:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => void rename(t.id, t.title)}
                        aria-label="Rename conversation"
                        className="rounded-md p-1 text-ink-3 transition hover:bg-card hover:text-ink"
                      >
                        <Pencil className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeThread(t.id)}
                        aria-label="Delete conversation"
                        className="rounded-md p-1 text-ink-3 transition hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>

        <p className="border-t border-line px-3 py-2 text-[10.5px] leading-relaxed text-ink-3">
          Chats are kept for {AI_HISTORY_DAYS} days, then deleted automatically.
        </p>
      </aside>

      {/* ── Conversation ────────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
        <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
          <button
            type="button"
            onClick={() => void openHistory()}
            className="flex size-9 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink lg:hidden"
            aria-label="Open history"
          >
            <History className="size-4" />
          </button>
          {/* Who is answering, said once at the top. When a named agent is
              speaking the header carries their name — otherwise nothing on
              screen distinguishes their reply from the house assistant's. */}
          {agent ? (
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black",
                ACCENT_CLS[agent.accent] ?? ACCENT_CLS.ai,
              )}
              aria-hidden
            >
              {initials(agent.name)}
            </span>
          ) : (
            <UnikAiBadge size="sm" />
          )}
          <h1 className="min-w-0 flex-1 truncate text-[13.5px] font-bold tracking-tight text-ink">
            {agent?.name ?? "Unik AI"}
          </h1>
          {started ? (
            <>
              <button
                type="button"
                onClick={regenerate}
                disabled={thinking}
                className="hidden rounded-lg px-2 py-1 text-[11.5px] font-semibold text-ink-3 transition hover:bg-card-2 hover:text-ink disabled:opacity-40 sm:inline-flex sm:items-center sm:gap-1"
              >
                <RefreshCw className="size-3.5" /> Retry
              </button>
              <button type="button" onClick={newChat} className={btn("soft", "sm")}>
                <MessageSquarePlus className="size-3.5" /> New
              </button>
            </>
          ) : null}
        </header>

        {/* Thin progress line under the header — the one place a percentage
            belongs, out of the way of what someone is reading. */}
        <div className="h-0.5 shrink-0 overflow-hidden bg-transparent" aria-hidden>
          <div
            className={cn(
              "h-full bg-gradient-to-r from-ai to-brand transition-[width,opacity] duration-200",
              thinking ? "opacity-100" : "opacity-0",
            )}
            style={{ width: `${thinking ? progress : 100}%` }}
          />
        </div>

        <div className="scroll-panel min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5">
          {!started ? (
            <Launchpad knows={knows} onAsk={(p) => void send(p)} />
          ) : (
            <div className="mx-auto max-w-2xl space-y-4">
              {messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end gap-2.5">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap text-white">
                      {m.text}
                    </div>
                    <Avatar name={profile.name || "You"} src={profile.avatarUrl} size={28} />
                  </div>
                ) : (
                  <div key={m.id} className="group/ai flex gap-2.5">
                    <UnikAiBadge size="sm" className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <MarkdownView text={m.text} />
                      {m.refs?.length ? <AiRefs refs={m.refs} /> : null}
                      <button
                        type="button"
                        onClick={() => void copyMessage(m)}
                        className="mt-1.5 inline-flex items-center gap-1 rounded-md text-[11px] font-semibold text-ink-3 opacity-0 transition group-hover/ai:opacity-100 focus-visible:opacity-100 hover:text-ink"
                      >
                        {copiedId === m.id ? (
                          <>
                            <Check className="size-3" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ),
              )}

              {thinking ? (
                <div className="flex gap-2.5" aria-live="polite">
                  <UnikAiBadge size="sm" className="mt-0.5 animate-pulse" />
                  <div className="min-w-0 flex-1">
                    {streaming ? (
                      /* The answer, as it is being written. A caret on the last
                         character is the whole trick — it is what tells someone
                         this is live rather than stalled. */
                      <div>
                        <MarkdownView text={live} />
                        <span className="mt-1 inline-block h-[1.05em] w-[2px] animate-pulse bg-ai align-baseline" />
                      </div>
                    ) : (
                      <>
                        <p className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
                          <span className="ub-ai-shimmer">Reading your account…</span>
                          <span className="tabular-nums text-ai">{progress}%</span>
                        </p>
                        <div className="mt-2 space-y-1.5">
                          <span className="block h-3 w-4/5 animate-pulse rounded bg-card-2" />
                          <span className="block h-3 w-3/5 animate-pulse rounded bg-card-2" />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : null}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* ── Composer ──────────────────────────────────────────────────── */}
        <div className="shrink-0 border-t border-line p-2.5 sm:p-3">
          <div className="mx-auto flex max-w-2xl items-end gap-2 rounded-2xl border border-line bg-card-2/60 px-3 py-2 transition focus-within:border-ai/40 focus-within:bg-card">
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder="Ask about your business — catalogue, buyers, RFQs, growth"
              aria-label="Ask Unik AI"
              className="max-h-44 min-h-[1.5rem] w-full flex-1 resize-none bg-transparent py-1 text-[14px] leading-relaxed outline-none placeholder:text-ink-3"
            />
            <button
              type="button"
              onClick={() => void send(input)}
              disabled={!input.trim() || thinking}
              aria-label="Send"
              className="mb-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-ai text-white transition hover:brightness-110 disabled:opacity-35"
            >
              {thinking ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </button>
          </div>
          <p className="mx-auto mt-1.5 max-w-2xl text-center text-[10.5px] text-ink-3">
            Answers use your live account data. Check anything before you act on it.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Empty state ───────────────────────────────────────────────────────── */

function Launchpad({ knows, onAsk }: { knows: string[]; onAsk: (p: string) => void }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-2">
      <div className="text-center">
        <UnikAiBadge size="lg" className="mx-auto" />
        <h2 className="mt-3 text-[20px] font-black tracking-tight text-ink">
          What are we working on?
        </h2>
        <p className="mx-auto mt-1 max-w-sm text-[13px] leading-relaxed text-ink-3">
          Ask anything, run an agent, or start from a module. Every answer is written against
          your live account.
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-1.5">
        {PROMPTS.map((p) => (
          <button key={p} type="button" onClick={() => onAsk(p)} className="inline-flex min-h-9 items-center rounded-full">
            <Chip className="border border-line bg-card font-semibold text-ink-2 transition hover:border-ai/30 hover:text-ink">
              {p}
            </Chip>
          </button>
        ))}
      </div>

      <section>
        <h3 className="mb-2 text-[11px] font-bold tracking-[0.12em] text-ink-3 uppercase">
          AI modules
        </h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {MODULES.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.title}
                onClick={() => onAsk(t.prompt)}
                className="card card-hover flex items-start gap-3 p-3 text-left"
              >
                <span
                  className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", t.cls)}
                >
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold">{t.title}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-ink-3" />
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-relaxed text-ink-3">
                    {t.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Agents are not repeated here — they live in the rail, where they stay
          reachable after a conversation has started. */}

      <section className="card p-3.5">
        <h3 className="text-[13px] font-bold">What Unik AI knows about you</h3>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-3">
          Every answer is written against your live account — profile, businesses, catalogue,
          RFQs, quotes, network and how your posts perform. Message text is never read.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {knows.length ? (
            knows.map((m) => (
              <Chip key={m} className="bg-card-2 font-semibold text-ink-2">
                {m}
              </Chip>
            ))
          ) : (
            <p className="text-[11px] text-ink-3">
              Your profile is nearly empty, so answers will stay general —{" "}
              <Link href="/settings" className="font-semibold text-brand">
                fill in your business details
              </Link>{" "}
              and Unik AI gets specific.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
