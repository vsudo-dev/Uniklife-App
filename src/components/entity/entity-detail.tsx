import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustScore, Verified } from "@/components/ui/badge";
import { StatTile } from "@/components/ui/stat-tile";
import { EntityActions } from "./entity-actions";
import { EntityPrimary } from "./entity-primary";
import { AiInsight } from "./ai-insight";
import { cn } from "@/lib/utils";
import type { UniversalEntity } from "@/lib/entities";

/* One shell for every entity type — cover, identity, universal actions, stats,
   description, universal AI. Type-specific bits come via EntityPrimary + extra. */
export function EntityDetail({
  entity,
  backHref,
  backLabel,
  extra,
}: {
  entity: UniversalEntity;
  backHref: string;
  backLabel: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink"
      >
        <ArrowLeft className="size-4" /> {backLabel}
      </Link>

      <div className="card overflow-hidden">
        <div className={cn("h-32 bg-gradient-to-br sm:h-40", entity.cover)} />
        <div className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Avatar
              name={entity.avatarName}
              size={80}
              shape={entity.square ? "squircle" : "circle"}
              className="-mt-14 ring-4 ring-card"
            />
            <EntityActions entity={entity} />
          </div>

          <div className="mt-3">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight">
              {entity.title}
              {entity.verified && <Verified className="size-5" />}
              {entity.trust != null && <TrustScore score={entity.trust} />}
            </h1>
            <p className="mt-0.5 text-sm text-ink-2">{entity.subtitle}</p>
            {entity.chips.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {entity.chips.map((c) => (
                  <Chip key={c} className="bg-card-2 font-semibold text-ink-2">
                    {c}
                  </Chip>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <EntityPrimary entity={entity} />
          </div>

          {entity.stats.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
              {entity.stats.map((s) => (
                <StatTile key={s.label} value={s.value} label={s.label} />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card p-4">
        <h2 className="text-sm font-bold">About</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{entity.description}</p>
      </div>

      {extra}

      <AiInsight type={entity.type} />

      <p className="px-1 text-[11px] text-ink-3">
        Entity · {entity.type} · unikbiz.in{entity.url}
      </p>
    </div>
  );
}
