"use client";

import { Sparkles } from "lucide-react";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import type { EntityType } from "@/lib/entities";

/* Universal AI — every entity supports summarize / compare / insights. */
export function AiInsight({ type }: { type: EntityType }) {
  return (
    <div className="card border-ai/20 bg-gradient-to-br from-ai/10 via-transparent to-brand/10 p-4">
      <div className="flex items-center gap-2">
        <Sparkles className="size-4 text-ai" />
        <h3 className="text-[13px] font-bold">Ask Unik AI</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-2">
        Summarize, compare or get growth insights about this {type}.
      </p>
      <button onClick={() => toast(`Unik AI is analysing this ${type}…`, "ai")} className={btn("ai", "sm", "mt-2.5")}>
        Generate insights
      </button>
    </div>
  );
}
