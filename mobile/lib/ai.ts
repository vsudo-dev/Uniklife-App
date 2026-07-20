/**
 * Unik AI — web ai-gateway parity for React Native.
 * Live: supabase.functions.invoke("ai-gateway")
 * Offline: practical MSME heuristics (same spirit as web).
 */
import { supabase } from "@/lib/supabase";

export type AiRole = "user" | "ai";

export type AiMessage = {
  id: string;
  role: AiRole;
  text: string;
  bullets?: string[];
  createdAt: number;
};

export type AiModule = {
  id: string;
  title: string;
  desc: string;
  icon: string;
  accent: "brand" | "market" | "events" | "learn" | "gold" | "ai" | "green";
  prompt: string;
};

export type AiAgent = {
  id: string;
  name: string;
  desc: string;
  icon: string;
  accent: "brand" | "market" | "events" | "learn" | "gold" | "ai" | "green";
  prompt: string;
};

export const AI_MODULES: AiModule[] = [
  {
    id: "advisor",
    title: "Business Advisor",
    desc: "SWOT, pricing, expansion",
    icon: "trending-up-outline",
    accent: "brand",
    prompt: "Give me a quick SWOT of my business",
  },
  {
    id: "leads",
    title: "Lead Generator",
    desc: "Buyers matching your catalogue",
    icon: "locate-outline",
    accent: "market",
    prompt: "Find buyers matching my product catalogue",
  },
  {
    id: "profile",
    title: "Profile Optimizer",
    desc: "Lift trust & discoverability",
    icon: "person-circle-outline",
    accent: "brand",
    prompt: "How do I improve my trust score and profile?",
  },
  {
    id: "health",
    title: "Business Health",
    desc: "Weekly pulse & fixes",
    icon: "pulse-outline",
    accent: "green",
    prompt: "Give me my business health score and what to fix",
  },
  {
    id: "content",
    title: "Content Generator",
    desc: "Posts in your tone",
    icon: "create-outline",
    accent: "events",
    prompt: "Write a launch post for my new packaging line",
  },
  {
    id: "ideas",
    title: "Idea Validator",
    desc: "Stress-test a move",
    icon: "bulb-outline",
    accent: "gold",
    prompt: "Validate the idea of recycled PET packaging for exports",
  },
];

export const AI_AGENTS: AiAgent[] = [
  {
    id: "sales",
    name: "Sales Agent",
    desc: "Qualify leads & draft follow-ups",
    icon: "handshake-outline",
    accent: "gold",
    prompt:
      "Act as my Sales Agent — qualify my open leads and draft follow-ups",
  },
  {
    id: "marketing",
    name: "Marketing Agent",
    desc: "Plan campaigns & content",
    icon: "megaphone-outline",
    accent: "events",
    prompt:
      "Act as my Marketing Agent — plan this week's content calendar",
  },
  {
    id: "research",
    name: "Research Agent",
    desc: "Market & competitor scans",
    icon: "search-outline",
    accent: "brand",
    prompt:
      "Act as my Research Agent — scan competitors in Surat textiles",
  },
  {
    id: "growth",
    name: "Growth Agent",
    desc: "90-day growth roadmap",
    icon: "rocket-outline",
    accent: "green",
    prompt:
      "Act as my Growth Agent — build a 90-day export growth plan",
  },
];

export const AI_STARTERS = [
  "Which products should I push this quarter?",
  "Find GST-verified brass suppliers near Rajkot",
  "Write a festive offer post for my store",
  "How do I improve cash flow this month?",
  "Compare me to competitors in Surat textiles",
];

export const AI_MEMORY_CHIPS = [
  "Sourcing & supply chain",
  "Textiles · packaging · electronics",
  "English + Telugu",
  "Concise, business tone",
];

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function makeUserMessage(text: string): AiMessage {
  return { id: uid(), role: "user", text: text.trim(), createdAt: Date.now() };
}

export function makeAiMessage(
  text: string,
  bullets?: string[],
): AiMessage {
  return {
    id: uid(),
    role: "ai",
    text: bullets?.length ? "" : text,
    bullets,
    createdAt: Date.now(),
  };
}

/** Local heuristic reply when gateway is offline — web parity. */
export function offlineAiReply(prompt: string): string[] {
  const p = prompt.toLowerCase();
  if (
    p.includes("supplier") ||
    p.includes("brass") ||
    p.includes("source") ||
    p.includes("vendor")
  ) {
    return [
      "3 GST-verified matches near Rajkot: Mehta Precision Works (Trust: Excellent, ~1 hr response), plus 2 more.",
      "Mehta Precision holds 5-micron tolerance and already lists brass CNC inserts — strongest fit.",
      "Next step: send a one-tap RFQ for 25k pcs and ask for a quarterly-commitment price.",
    ];
  }
  if (
    p.includes("post") ||
    p.includes("marketing") ||
    p.includes("caption") ||
    p.includes("content") ||
    p.includes("campaign")
  ) {
    return [
      "Draft: “New export-grade packaging line is live 📦 — 30% lighter, fully recyclable, GST-invoiced. DM for samples.”",
      "Suggested hashtags: #MSMEExports #Packaging #MakeInIndia.",
      "Best time to post: Wed 10 AM. Want me to schedule it to your feed?",
    ];
  }
  if (p.includes("price") || p.includes("pricing") || p.includes("quote")) {
    return [
      "Your ₹240/m organic cotton sits just above the ₹236 median — competitive given your 4.9 rating.",
      "For bulk (>2,000 m) consider ₹228 to win volume buyers without hurting margin.",
      "I can generate a tiered price list and attach it to your catalogue.",
    ];
  }
  if (
    p.includes("lead") ||
    p.includes("sales") ||
    p.includes("push") ||
    p.includes("quarter")
  ) {
    return [
      "Push organic cotton and brass components this quarter — both show rising demand and healthy margin.",
      "5 buyers currently match your catalogue; UrbanKart Retail is the highest-fit open lead.",
      "Responding within an hour has doubled your win rate — prioritise the 2-day-old RFQ.",
    ];
  }
  if (p.includes("competitor")) {
    return [
      "Top Surat textile competitors cluster on price; your edge is verification + response time.",
      "You reply ~30 min vs their ~2 hr average — lead with that on your business page.",
      "Gap to close: add 2 client reviews to move Trust from Excellent (92) toward 95.",
    ];
  }
  if (
    p.includes("growth") ||
    p.includes("plan") ||
    p.includes("export") ||
    p.includes("expand")
  ) {
    return [
      "90-day export plan: (1) EU-ready certifications, (2) 3 pilot buyers, (3) tiered quarterly pricing.",
      "Weeks 1–4: certifications + catalogue polish. Weeks 5–8: outreach. Weeks 9–12: close 2 pilots.",
      "Projected: +23% qualified leads if response time stays under an hour.",
    ];
  }
  if (
    p.includes("cash") ||
    p.includes("finance") ||
    p.includes("funding") ||
    p.includes("invoice")
  ) {
    return [
      "Cash flow: 3 invoices are past net-15 — send AI follow-ups today to recover ~₹8.6L.",
      "Offer 2% early-payment discount on large orders to pull receivables forward.",
      "For growth capital, your profile qualifies for MSME working-capital schemes — want the list?",
    ];
  }
  if (p.includes("swot") || p.includes("health") || p.includes("business")) {
    return [
      "Strengths: verified, fast-responding, strong repeat rate (68%).",
      "Opportunities: EU exports, D2C packaging demand up 18%.",
      "Watch: thin margins on new lines; add reviews to lift trust and search rank.",
    ];
  }
  return [
    "Based on your profile, catalogue and recent activity, focus on your highest-fit open lead first.",
    "Push organic cotton and brass components — rising demand and healthy margins.",
    "Add 2 client reviews to lift your trust score and win more enquiries.",
  ];
}

function bulletsFromText(text: string): string[] {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter(Boolean)
    .slice(0, 10);
}

export type AskAiResult = {
  message: AiMessage;
  providerLabel?: string;
  offline?: boolean;
  error?: string;
};

/**
 * Ask Unik AI via cloud gateway; falls back to offline heuristics.
 */
export async function askUnikAi(input: {
  prompt: string;
  userId?: string | null;
  history?: { role: "user" | "assistant"; content: string }[];
}): Promise<AskAiResult> {
  const prompt = input.prompt.trim();
  if (!prompt) {
    return {
      message: makeAiMessage("Ask me something about your business."),
      error: "Empty prompt",
    };
  }

  if (supabase) {
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: {
          prompt,
          user_id: input.userId ?? undefined,
          source: "unik-ai-mobile",
          messages: input.history,
        },
      });

      if (!error && data && typeof data === "object") {
        const row = data as Record<string, unknown>;
        const text =
          (typeof row.text === "string" && row.text) ||
          (typeof row.reply === "string" && row.reply) ||
          (typeof row.content === "string" && row.content) ||
          "";
        if (text.trim()) {
          const bullets = bulletsFromText(text);
          const providerName =
            typeof row.provider_name === "string"
              ? row.provider_name
              : typeof row.provider === "string"
                ? row.provider
                : null;
          const model = typeof row.model === "string" ? row.model : null;
          const providerLabel = providerName
            ? `${providerName}${model ? ` · ${model}` : ""}`
            : undefined;
          return {
            message: makeAiMessage(
              bullets.length > 1 ? "" : text.trim(),
              bullets.length > 1 ? bullets : undefined,
            ),
            providerLabel,
          };
        }
      }
    } catch {
      /* fall through */
    }
  }

  // Offline / gateway unavailable
  await new Promise((r) => setTimeout(r, 500));
  return {
    message: makeAiMessage("", offlineAiReply(prompt)),
    offline: true,
    providerLabel: "Offline assistant",
  };
}
