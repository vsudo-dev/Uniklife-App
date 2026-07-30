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
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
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
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  UserCog,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import {
  AI_HISTORY_DAYS,
  deleteAiThread,
  historyBucket,
  invalidateAiHistory,
  listAiThreads,
  loadAiThread,
  renameAiThread,
  type AiThread,
} from "@/lib/ai-history";
import { copyTextToClipboard } from "@/lib/posts";
import { supabase } from "@/lib/supabase/client";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Msg = { id: number; role: "user" | "ai"; text: string; bullets?: string[] };

const MODULES: { title: string; desc: string; icon: LucideIcon; cls: string; prompt: string }[] = [
  { title: "Business Advisor", desc: "SWOT, pricing, expansion", icon: TrendingUp, cls: "bg-analytics/10 text-analytics", prompt: "Give me a quick SWOT of my business" },
  { title: "Lead Generator", desc: "Buyers matching your catalogue", icon: Target, cls: "bg-market/10 text-market", prompt: "Find buyers matching my product catalogue" },
  { title: "Profile Optimizer", desc: "Lift trust & discoverability", icon: UserCog, cls: "bg-brand/10 text-brand", prompt: "How do I improve my trust score and profile?" },
  { title: "Business Health", desc: "Weekly pulse & fixes", icon: Gauge, cls: "bg-community/10 text-community", prompt: "Give me my business health score and what to fix" },
  { title: "Content Generator", desc: "Posts in your tone", icon: PenLine, cls: "bg-events/10 text-events", prompt: "Write a launch post for my new packaging line" },
  { title: "Idea Validator", desc: "Stress-test a move", icon: Lightbulb, cls: "bg-gold/10 text-gold", prompt: "Validate the idea of recycled PET packaging for exports" },
];

const AGENTS: { name: string; desc: string; icon: LucideIcon; cls: string; prompt: string }[] = [
  { name: "Sales Agent", desc: "Qualify leads & draft follow-ups", icon: Handshake, cls: "bg-gold/10 text-gold", prompt: "Act as my Sales Agent — qualify my open leads and draft follow-ups" },
  { name: "Marketing Agent", desc: "Plan campaigns & content", icon: Megaphone, cls: "bg-events/10 text-events", prompt: "Act as my Marketing Agent — plan this week's content calendar" },
  { name: "Research Agent", desc: "Market & competitor scans", icon: Search, cls: "bg-analytics/10 text-analytics", prompt: "Act as my Research Agent — scan competitors in Surat textiles" },
  { name: "Growth Agent", desc: "90-day growth roadmap", icon: Rocket, cls: "bg-community/10 text-community", prompt: "Act as my Growth Agent — build a 90-day export growth plan" },
];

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
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const products = useStore((s) => s.products);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [threads, setThreads] = useState<AiThread[] | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const idRef = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);
  const progress = useAskProgress(thinking);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /* A plain read of what the account carries — the same facts the gateway
     sends the model, shown so nobody has to guess why an answer was specific
     or general. */
  const knows = useMemo(() => {
    const out: string[] = [];
    if (business.name) out.push(business.name);
    if (business.category) out.push(business.category);
    else if (profile.role) out.push(profile.role);
    if (profile.city) out.push(profile.city);
    const mine = business.id
      ? products.filter((p) => p.businessId === business.id).length
      : 0;
    if (mine) out.push(`${mine} catalogue item${mine === 1 ? "" : "s"}`);
    if (profile.trust != null) out.push(`Trust ${profile.trust}`);
    return out.slice(0, 6);
  }, [
    business.id,
    business.name,
    business.category,
    profile.role,
    profile.city,
    profile.trust,
    products,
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
    setMessages(
      rows.map((r) => ({
        id: idRef.current++,
        role: r.role === "user" ? "user" : "ai",
        text: r.content,
        bullets: r.role === "user" ? undefined : toBullets(r.content),
      })),
    );
    setHistoryOpen(false);
    scrollToEnd();
  }

  function newChat() {
    setMessages([]);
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
    scrollToEnd();

    let failure: string | null = null;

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
            source: "unik-ai",
          },
        });
        if (!mounted.current) return;
        if (!error && data?.text) {
          const bullets = toBullets(String(data.text));
          setMessages((m) => [
            ...m,
            {
              id: idRef.current++,
              role: "ai",
              text: bullets.length > 1 ? "" : String(data.text),
              bullets: bullets.length > 1 ? bullets : undefined,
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
    const text = m.bullets?.length ? m.bullets.map((b) => `• ${b}`).join("\n") : m.text;
    const ok = await copyTextToClipboard(text);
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
    <div className="flex h-[calc(100dvh-3.5rem-2rem)] min-h-[32rem] gap-3">
      {/* ── History rail ────────────────────────────────────────────────── */}
      <aside
        className={cn(
          "flex w-[15.5rem] shrink-0 flex-col rounded-2xl border border-line bg-card",
          historyOpen ? "flex" : "hidden lg:flex",
        )}
        aria-label="Conversation history"
      >
        <div className="flex items-center gap-2 border-b border-line p-2.5">
          <button type="button" onClick={newChat} className={cn(btn("soft", "sm"), "flex-1")}>
            <MessageSquarePlus className="size-3.5" /> New chat
          </button>
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            className="rounded-lg p-1.5 text-ink-3 transition hover:bg-card-2 hover:text-ink lg:hidden"
            aria-label="Close history"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="scroll-panel min-h-0 flex-1 overflow-y-auto p-1.5">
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
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-card">
        <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
          <button
            type="button"
            onClick={() => void openHistory()}
            className="rounded-lg p-1.5 text-ink-3 transition hover:bg-card-2 hover:text-ink lg:hidden"
            aria-label="Open history"
          >
            <History className="size-4" />
          </button>
          <span className="flex size-7 items-center justify-center rounded-[10px] bg-ai/12 text-ai">
            <Sparkles className="size-3.5" strokeWidth={2} />
          </span>
          <h1 className="min-w-0 flex-1 truncate text-[13.5px] font-bold tracking-tight text-ink">
            Unik AI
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
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-ai/12 text-ai">
                      <Sparkles className="size-3.5" strokeWidth={2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      {m.bullets?.length ? (
                        <ul className="space-y-1.5">
                          {m.bullets.map((b, i) => (
                            <li
                              key={i}
                              className="flex gap-2 text-[14px] leading-relaxed text-ink"
                            >
                              <span className="mt-[0.55em] size-1 shrink-0 rounded-full bg-ai" />
                              <span className="min-w-0">{b}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[14px] leading-relaxed whitespace-pre-wrap text-ink">
                          {m.text}
                        </p>
                      )}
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
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-ai/12 text-ai">
                    <Sparkles className="size-3.5 animate-pulse" strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[13px] font-medium text-ink-2">
                      Working on it
                      <span className="tabular-nums text-ai">{progress}%</span>
                    </p>
                    <div className="mt-2 space-y-1.5">
                      <span className="block h-3 w-4/5 animate-pulse rounded bg-card-2" />
                      <span className="block h-3 w-3/5 animate-pulse rounded bg-card-2" />
                    </div>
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
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-ai/20 to-brand/10 text-ai">
          <Sparkles className="size-6" strokeWidth={1.8} />
        </span>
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
          <button key={p} type="button" onClick={() => onAsk(p)}>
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

      <section>
        <h3 className="mb-2 text-[11px] font-bold tracking-[0.12em] text-ink-3 uppercase">
          AI agents
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {AGENTS.map((a) => {
            const Icon = a.icon;
            return (
              <button
                key={a.name}
                onClick={() => onAsk(a.prompt)}
                className="card card-hover p-3 text-left"
              >
                <span className={cn("flex size-9 items-center justify-center rounded-xl", a.cls)}>
                  <Icon className="size-4" />
                </span>
                <p className="mt-2 text-[12.5px] font-bold">{a.name}</p>
                <p className="text-[11px] text-ink-3">{a.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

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

/** Split a reply into bullets when it reads as a list; otherwise leave it prose. */
function toBullets(text: string): string[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
  return lines.length > 1 ? lines.slice(0, 12) : [];
}
