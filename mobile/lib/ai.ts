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

export type AiRef = {
  type: "business" | "product" | "rfq" | "event" | "course" | "community";
  title: string;
  subtitle?: string;
  href: string;
};

/**
 * A named agent with its own voice — Venu Kalyan, and anyone added after.
 *
 * The `AiAgent` entries above are prompt shortcuts: tapping one sends a
 * sentence as the member's own message. A persona is a different thing — it
 * owns the SYSTEM prompt for every turn of the conversation, so the character
 * holds instead of evaporating after the first reply. The prompt itself never
 * reaches the app; the client sends only `key` and the gateway looks it up.
 */
export type AiPersona = {
  key: string;
  name: string;
  tagline: string;
  icon: string;
  accent: string;
  greeting: string;
};

let personaCache: AiPersona[] | null = null;

/** The agents a member can talk to, in display order. Cached for the session. */
export async function listAiPersonas(): Promise<AiPersona[]> {
  if (personaCache) return personaCache;
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from("ai_personas_public")
      .select("key, name, tagline, icon, accent, greeting, sort_order")
      .order("sort_order", { ascending: true });
    if (error || !data) return [];
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    personaCache = (data as Record<string, unknown>[]).map((r) => ({
      key: str(r.key),
      name: str(r.name),
      tagline: str(r.tagline),
      icon: str(r.icon) || "sparkles-outline",
      accent: str(r.accent) || "ai",
      greeting: str(r.greeting),
    }));
    return personaCache;
  } catch {
    return [];
  }
}

export type AskAiResult = {
  message: AiMessage;
  /** Thread to continue on the next turn — returned by the gateway. */
  threadId?: string | null;
  /** Real Uniklife listings behind the answer, rendered as link cards. */
  refs?: AiRef[];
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
  /** Continue an existing conversation. The gateway returns the id to reuse. */
  threadId?: string | null;
  /** Key of the named agent answering, or null for the house assistant. */
  agent?: string | null;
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
          thread_id: input.threadId ?? null,
          agent: input.agent ?? null,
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
          /* Kept whole: the answer is Markdown and the screen renders it as
             such. Splitting it into bullets here is what turned headings and
             tables into rows of pipes. */
          return {
            message: makeAiMessage(text.trim()),
            threadId: typeof row.thread_id === "string" ? row.thread_id : null,
            refs: Array.isArray(row.refs) ? (row.refs as AiRef[]) : [],
          };
        }
      }
      return {
        message: makeAiMessage(
          "I couldn't reach the model just now, so I won't guess at your numbers. Try again in a moment.",
        ),
        error: error?.message,
        offline: true,
      };
    } catch (e) {
      return {
        message: makeAiMessage(
          "I couldn't reach the model just now, so I won't guess at your numbers. Try again in a moment.",
        ),
        error: e instanceof Error ? e.message : undefined,
        offline: true,
      };
    }
  }

  /*
    No canned answer.

    This used to reply from a local script full of invented specifics — "your
    ₹240/m organic cotton", "3 invoices past net-15" — to members who sell
    neither. It read as though the assistant knew the account when it had not
    been reached at all.
  */
  return {
    message: makeAiMessage(
      "Unik AI is offline right now. Reconnect and ask again — I won't invent numbers for your business.",
    ),
    offline: true,
  };
}
