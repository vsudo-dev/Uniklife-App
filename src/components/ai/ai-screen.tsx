"use client";

import { useEffect, useRef, useState } from "react";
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

const MEMORY = ["Sourcing & supply chain", "Textiles · packaging · electronics", "English + Telugu", "Concise, business tone"];

function aiReply(prompt: string): string[] {
  const p = prompt.toLowerCase();
  if (p.includes("supplier") || p.includes("brass") || p.includes("source") || p.includes("vendor"))
    return [
      "3 GST-verified matches near Rajkot: Mehta Precision Works (Trust: Excellent, ~1 hr response), plus 2 more.",
      "Mehta Precision holds 5-micron tolerance and already lists brass CNC inserts — strongest fit.",
      "Next step: send a one-tap RFQ for 25k pcs and ask for a quarterly-commitment price.",
    ];
  if (p.includes("post") || p.includes("marketing") || p.includes("caption") || p.includes("content") || p.includes("campaign"))
    return [
      "Draft: “New export-grade packaging line is live 📦 — 30% lighter, fully recyclable, GST-invoiced. DM for samples.”",
      "Suggested hashtags: #MSMEExports #Packaging #MakeInIndia.",
      "Best time to post: Wed 10 AM. Want me to schedule it to your feed?",
    ];
  if (p.includes("price") || p.includes("pricing") || p.includes("quote"))
    return [
      "Your ₹240/m organic cotton sits just above the ₹236 median — competitive given your 4.9 rating.",
      "For bulk (>2,000 m) consider ₹228 to win volume buyers without hurting margin.",
      "I can generate a tiered price list and attach it to your catalogue.",
    ];
  if (p.includes("lead") || p.includes("sales") || p.includes("push") || p.includes("quarter"))
    return [
      "Push organic cotton and brass components this quarter — both show rising demand and healthy margin.",
      "5 buyers currently match your catalogue; UrbanKart Retail is the highest-fit open lead.",
      "Responding within an hour has doubled your win rate — prioritise the 2-day-old RFQ.",
    ];
  if (p.includes("competitor"))
    return [
      "Top Surat textile competitors cluster on price; your edge is verification + response time.",
      "You reply ~30 min vs their ~2 hr average — lead with that on your business page.",
      "Gap to close: add 2 client reviews to move Trust from Excellent (92) toward 95.",
    ];
  if (p.includes("growth") || p.includes("plan") || p.includes("export") || p.includes("expand"))
    return [
      "90-day export plan: (1) EU-ready certifications, (2) 3 pilot buyers, (3) tiered quarterly pricing.",
      "Weeks 1–4: certifications + catalogue polish. Weeks 5–8: outreach to matched buyers. Weeks 9–12: close 2 pilots.",
      "Projected: +23% qualified leads if response time stays under an hour.",
    ];
  if (p.includes("cash") || p.includes("finance") || p.includes("funding") || p.includes("invoice"))
    return [
      "Cash flow: 3 invoices are past net-15 — send AI follow-ups today to recover ~₹8.6L.",
      "Offer 2% early-payment discount on large orders to pull receivables forward.",
      "For growth capital, your profile qualifies for MSME working-capital schemes — want the list?",
    ];
  if (p.includes("swot") || p.includes("health") || p.includes("business"))
    return [
      "Strengths: verified, fast-responding, strong repeat rate (68%).",
      "Opportunities: EU exports, D2C packaging demand up 18%.",
      "Watch: thin margins on new lines; add reviews to lift trust and search rank.",
    ];
  return [
    "Based on your profile, catalogue and recent activity, focus on your highest-fit open lead first.",
    "Push organic cotton and brass components — rising demand and healthy margins.",
    "Add 2 client reviews to lift your trust score and win more enquiries.",
  ];
}

export function AiScreen() {
  const authUser = useStore((s) => s.authUser);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const idRef = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const replyTimer = useRef<number | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void getDefaultAiService().then(({ data }) => {
      if (data) setProviderLabel(`${data.name}${data.model ? ` · ${data.model}` : ""}`);
    });
    return () => {
      mounted.current = false;
      if (replyTimer.current != null) window.clearTimeout(replyTimer.current);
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

    // Prefer platform default via ai-gateway; fall back to local heuristics.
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
      } catch {
        /* fall through to offline reply */
      }
    }

    if (replyTimer.current != null) window.clearTimeout(replyTimer.current);
    replyTimer.current = window.setTimeout(() => {
      replyTimer.current = null;
      if (!mounted.current) return;
      setMessages((m) => [...m, { id: idRef.current++, role: "ai", text: "", bullets: aiReply(t) }]);
      setThinking(false);
      scrollToEnd();
    }, 750);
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
            <h2 className="text-sm font-bold">What Unik AI remembers</h2>
            <p className="mt-0.5 text-xs text-ink-3">You control your AI memory — edit or clear it anytime.</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {MEMORY.map((m) => (
                <Chip key={m} className="bg-card-2 font-semibold text-ink-2">
                  {m}
                </Chip>
              ))}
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
