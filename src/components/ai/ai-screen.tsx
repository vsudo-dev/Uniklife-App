"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Gauge,
  Handshake,
  Lightbulb,
  Megaphone,
  PenLine,
  Plus,
  Rocket,
  Search,
  Send,
  Sparkles,
  Target,
  TrendingUp,
  UserCog,
} from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { getDefaultAiService } from "@/lib/ai-services";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";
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

export function AiScreen() {
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const products = useStore((s) => s.products);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const idRef = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);

  /* A plain read of what the account actually carries — the same facts the
     gateway sends the model. Shown so nobody has to guess why an answer was
     specific or generic. */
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

  useEffect(() => {
    mounted.current = true;
    void getDefaultAiService().then(({ data }) => {
      if (data) setProviderLabel(`${data.name}${data.model ? ` · ${data.model}` : ""}`);
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  function scrollToEnd() {
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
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
       here beyond the question itself. */
    if (supabase) {
      try {
        const { data, error } = await supabase.functions.invoke("ai-gateway", {
          body: {
            prompt: t,
            user_id: authUser?.id,
            source: "unik-ai",
          },
        });
        if (!mounted.current) return;
        if (!error && data?.text) {
          const bullets = String(data.text)
            .split(/\n+/)
            .map((l) => l.replace(/^[-*•]\s*/, "").trim())
            .filter(Boolean)
            .slice(0, 8);
          setMessages((m) => [
            ...m,
            {
              id: idRef.current++,
              role: "ai",
              text: bullets.length > 1 ? "" : String(data.text),
              bullets: bullets.length > 1 ? bullets : undefined,
            },
          ]);
          if (data.provider_name) {
            setProviderLabel(
              `${data.provider_name}${data.model ? ` · ${data.model}` : ""}`,
            );
          }
          setThinking(false);
          scrollToEnd();
          return;
        }
        if (!mounted.current) return;
        failure = error?.message || (data as { error?: string } | null)?.error || null;
      } catch (e) {
        failure = e instanceof Error ? e.message : null;
      }
    }

    /*
      No canned answer here, on purpose.

      This used to fall back to a local script that replied with invented
      specifics — "your ₹240/m organic cotton", "3 invoices past net-15" — to
      members who sell neither. It read like the assistant knew the account
      when it knew nothing at all. When the real model cannot be reached, say
      that.
    */
    if (!mounted.current) return;
    setMessages((m) => [
      ...m,
      {
        id: idRef.current++,
        role: "ai",
        text:
          failure && /credit|limit|upgrade|402/i.test(failure)
            ? `${failure}`
            : "I couldn't reach the model just now, so I won't guess at your numbers. Try again in a moment.",
      },
    ]);
    setThinking(false);
    scrollToEnd();
  }

  const started = messages.length > 0 || thinking;

  return (
    <div className="space-y-4">
      {/* Hero + ask */}
      <div className="card relative overflow-hidden bg-gradient-to-br from-ai/15 via-transparent to-brand/10 p-5 sm:p-6">
        <div className="absolute -top-12 -right-12 size-40 rounded-full bg-ai/15 blur-3xl" aria-hidden />
        <div className="relative">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-ai">
            <span className="flex size-8 items-center justify-center rounded-xl bg-ai/15">
              <Sparkles className="size-4" />
            </span>
            <span className="text-[11px] font-bold tracking-[0.14em] uppercase">Unik AI</span>
            {providerLabel ? (
              <span className="hidden text-[10px] font-semibold text-ink-3 sm:inline">· {providerLabel}</span>
            ) : null}
          </div>
          {started && (
            <button type="button" onClick={() => setMessages([])} className={btn("soft", "sm")}>
              <Plus className="size-3.5" /> New chat
            </button>
          )}
        </div>
        <h1 className="mt-3 page-title text-xl sm:text-2xl">Your business operating system</h1>
        <p className="mt-1 max-w-lg text-sm text-ink-2">
          Ask anything, run an agent, or start from a module. AI assists — you decide.
        </p>
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-card px-3.5 py-2.5 shadow-soft">
          <Sparkles className="size-4 shrink-0 text-ai" />
          <input
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
            placeholder="Ask Unik AI — “which products should I push this quarter?”"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void send(input)}
          />
          <button
            type="button"
            onClick={() => void send(input)}
            disabled={!input.trim() || thinking}
            aria-label="Ask"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-ai text-white transition hover:brightness-110 disabled:opacity-40"
          >
            <Send className="size-4" />
          </button>
        </div>
        {!started && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {PROMPTS.map((p) => (
              <button key={p} type="button" onClick={() => void send(p)}>
                <Chip className="border border-line bg-card font-semibold text-ink-2 transition hover:border-ai/30 hover:text-ink">{p}</Chip>
              </button>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* Conversation */}
      {started && (
        <div className="space-y-3">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="ml-auto max-w-md rounded-2xl rounded-br-md bg-brand px-3.5 py-2.5 text-sm text-white">
                {m.text}
              </div>
            ) : (
              <div key={m.id} className="max-w-xl rounded-2xl rounded-bl-md border border-ai/20 bg-ai/5 p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-ai uppercase">
                  <Sparkles className="size-3.5" /> Unik AI
                </p>
                <ul className="mt-2 space-y-1.5">
                  {m.bullets?.map((b, i) => (
                    <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-ink">
                      <Sparkles className="mt-0.5 size-3.5 shrink-0 text-ai" />
                      {b}
                    </li>
                  ))}
                </ul>
              </div>
            ),
          )}
          {thinking && (
            <div className="flex max-w-xl items-center gap-2 rounded-2xl rounded-bl-md border border-ai/20 bg-ai/5 p-3.5 text-ai">
              <Sparkles className="size-4 animate-pulse" />
              <span className="text-[13px] font-medium">Unik AI is thinking…</span>
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      {/* Launchpad (empty state) */}
      {!started && (
        <>
          <section>
            <h2 className="mb-3 text-sm font-bold">AI modules</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {MODULES.map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.title} onClick={() => void send(t.prompt)} className="card card-hover flex items-start gap-3.5 p-4 text-left">
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", t.cls)}>
                      <Icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{t.title}</span>
                        <ArrowRight className="size-4 shrink-0 text-ink-3" />
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-ink-3">{t.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-bold">AI agents</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {AGENTS.map((a) => {
                const Icon = a.icon;
                return (
                  <button key={a.name} onClick={() => void send(a.prompt)} className="card card-hover p-4 text-left">
                    <span className={cn("flex size-10 items-center justify-center rounded-xl", a.cls)}>
                      <Icon className="size-5" />
                    </span>
                    <p className="mt-2.5 text-[13px] font-bold">{a.name}</p>
                    <p className="text-[11px] text-ink-3">{a.desc}</p>
                    <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-ai">
                      Run agent <ArrowRight className="size-3" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="card p-4">
            <h2 className="text-sm font-bold">What Unik AI knows about you</h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Every answer is written against your live account — profile, businesses, catalogue,
              RFQs, quotes, network and how your posts perform. Message text is never read.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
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

          <p className="text-center text-[11px] text-ink-3">
            AI never interrupts. Every output is editable and every decision stays yours.
          </p>
        </>
      )}
    </div>
  );
}
