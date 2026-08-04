"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  GraduationCap,
  HelpCircle,
  Package,
  Rocket,
  Sparkles,
  Target,
  ThumbsDown,
  ThumbsUp,
  Users,
  X,
} from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { slugify } from "@/lib/entities";
import { toast, useStore } from "@/lib/store";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";

type RecType = "business" | "product" | "lead" | "community" | "event" | "course" | "ai";
type Cat = "all" | "business" | "marketplace" | "community" | "events" | "learning" | "ai";

const TYPE_META: Record<RecType, { icon: LucideIcon; label: string; cls: string; action: string }> = {
  business: { icon: Building2, label: "Business", cls: "bg-brand/10 text-brand", action: "View" },
  product: { icon: Package, label: "Product", cls: "bg-market/10 text-market", action: "View" },
  lead: { icon: Target, label: "RFQ / Lead", cls: "bg-gold/10 text-gold", action: "View RFQ" },
  community: { icon: Users, label: "Community", cls: "bg-community/10 text-community", action: "Open" },
  event: { icon: CalendarDays, label: "Event", cls: "bg-events/10 text-events", action: "Open" },
  course: { icon: GraduationCap, label: "Course", cls: "bg-learn/10 text-learn", action: "Open" },
  ai: { icon: Sparkles, label: "Next step", cls: "bg-ai/10 text-ai", action: "Do this" },
};

type Rec = {
  id: string;
  type: RecType;
  cat: Cat;
  title: string;
  subtitle: string;
  score?: number;
  reasons: string[];
  href: string;
};

const CATS: { id: Cat; label: string }[] = [
  { id: "all", label: "For you" },
  { id: "ai", label: "Next steps" },
  { id: "business", label: "Business" },
  { id: "marketplace", label: "Marketplace" },
  { id: "community", label: "Community" },
  { id: "events", label: "Events" },
  { id: "learning", label: "Learning" },
];

/**
 * For You — recommendations built only from live store data (no RECS mock).
 */
export function RecommendView() {
  const router = useRouter();
  const businesses = useStore((s) => s.businesses);
  const products = useStore((s) => s.products);
  const communities = useStore((s) => s.communities);
  const events = useStore((s) => s.events);
  const courses = useStore((s) => s.courses);
  const rfqs = useStore((s) => s.rfqs);
  const profile = useStore((s) => s.userProfile);
  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);
  /* For You is a second front door into every section — it has to respect the
     same switches the nav does. */
  const surfaces = useSurfaces();

  const [cat, setCat] = useState<Cat>("all");
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [why, setWhy] = useState<Record<string, boolean>>({});

  const signals = useMemo(() => {
    const out: string[] = [];
    const city = userBusiness.city || profile.city;
    const catName = userBusiness.category || profile.company;
    if (catName) out.push(catName);
    if (city) out.push(city);
    if (userBusiness.exporter) out.push("Exporter");
    if (userBusiness.gst) out.push("GST verified");
    if (profile.role) out.push(profile.role);
    if (!out.length) out.push("Complete your business profile for better picks");
    return out.slice(0, 6);
  }, [userBusiness, profile]);

  const recs = useMemo(() => {
    const list: Rec[] = [];
    const myCity = (userBusiness.city || profile.city || "").toLowerCase();
    const myCat = (userBusiness.category || "").toLowerCase();
    const myName = (userBusiness.name || "").toLowerCase();
    const myId = authUser?.id;

    // Next steps (ai)
    if (!userBusiness.name?.trim()) {
      list.push({
        id: "ai-setup-biz",
        type: "ai",
        cat: "ai",
        title: "Add your business to the directory",
        subtitle: "Profile → Edit business · appears first in Directory",
        reasons: [
          "You don’t have a public business listing yet",
          "Buyers search the directory for verified partners",
          "Your card can show location, hours and GST",
        ],
        href: "/profile",
      });
    } else if (
      !(
        typeof userBusiness.lat === "number" &&
        typeof userBusiness.lng === "number" &&
        Number.isFinite(userBusiness.lat)
      )
    ) {
      list.push({
        id: "ai-pin",
        type: "ai",
        cat: "ai",
        title: "Pin your business on the map",
        subtitle: "Edit business → pin via GPS or address search",
        reasons: [
          "Mapped businesses show in Directory → Map",
          "Buyers can get directions to your location",
          "Improves “Nearby” discovery",
        ],
        href: "/businesses",
      });
    }
    if (userBusiness.name && products.filter((p) => p.seller === userBusiness.name).length === 0) {
      list.push({
        id: "ai-product",
        type: "ai",
        cat: "ai",
        title: "List your first product",
        subtitle: "Marketplace visibility · RFQs find you faster",
        reasons: [
          "Catalogue size is a trust signal",
          "Products appear in marketplace search",
          "Buyers can request quotes on listings",
        ],
        href: "/marketplace",
      });
    }

    // Businesses (exclude own)
    const bizScored = businesses
      .filter((b) => !b.isOwn && b.ownerId !== myId && b.name.toLowerCase() !== myName)
      .map((b) => {
        let score = 50;
        const reasons: string[] = [];
        if (myCity && b.city?.toLowerCase().includes(myCity.split(",")[0])) {
          score += 20;
          reasons.push(`Same city focus as you (${b.city})`);
        }
        if (myCat && b.category?.toLowerCase().includes(myCat.split(" ")[0] || myCat)) {
          score += 18;
          reasons.push(`Related category: ${b.category}`);
        }
        if (b.gst) {
          score += 8;
          reasons.push("GST verified");
        }
        if (b.exporter && userBusiness.exporter) {
          score += 10;
          reasons.push("Also exports — potential partner");
        }
        if (b.rating >= 4.5) {
          score += 6;
          reasons.push(`Strong rating ${b.rating}`);
        }
        if (!reasons.length) reasons.push("Active listing on Unikbiz");
        return { b, score: Math.min(99, score), reasons };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    for (const { b, score, reasons } of bizScored) {
      list.push({
        id: `biz-${b.id}`,
        type: "business",
        cat: "business",
        title: b.name,
        subtitle: [b.category, b.city, b.gst ? "GST" : ""].filter(Boolean).join(" · "),
        score,
        reasons,
        href: `/business/${b.slug || slugify(b.name)}`,
      });
    }

    // Products
    for (const p of products.slice(0, 6)) {
      if (myName && p.seller?.toLowerCase() === myName) continue;
      const reasons = [`Sold by ${p.seller}`, p.city ? `Based in ${p.city}` : "Marketplace listing"];
      if (myCity && p.city?.toLowerCase().includes(myCity.split(",")[0])) {
        reasons.unshift("Near your city");
      }
      list.push({
        id: `pr-${p.id}`,
        type: "product",
        cat: "marketplace",
        title: p.title,
        subtitle: `${p.price}${p.unit || ""} · ${p.seller}`,
        score: 70 + Math.min(20, Math.round((p.rating || 0) * 4)),
        reasons,
        href: `/product/${slugify(p.title)}`,
      });
    }

    // RFQs as leads
    for (const r of rfqs.slice(0, 5)) {
      list.push({
        id: `rfq-${r.id}`,
        type: "lead",
        cat: "marketplace",
        title: r.title,
        subtitle: [r.category, r.city, r.budget].filter(Boolean).join(" · "),
        score: 75,
        reasons: [
          "Open requirement on the platform",
          r.city ? `Deliver to ${r.city}` : "Check the RFQ details",
          r.closes ? `Closes: ${r.closes}` : "Still open",
        ],
        href: "/marketplace",
      });
    }

    // Communities
    for (const c of communities.slice(0, 5)) {
      const reasons = [`${c.members} members`, c.category ? `Category: ${c.category}` : "Industry community"];
      if (myCat && c.category?.toLowerCase().includes(myCat.split(" ")[0] || "")) {
        reasons.unshift("Matches your industry");
      }
      list.push({
        id: `cm-${c.id}`,
        type: "community",
        cat: "community",
        title: c.name,
        subtitle: [c.category, c.location || c.type].filter(Boolean).join(" · "),
        score: 72,
        reasons,
        href: `/community/${c.slug || c.id}`,
      });
    }

    // Events
    for (const e of events.slice(0, 5)) {
      list.push({
        id: `ev-${e.id}`,
        type: "event",
        cat: "events",
        title: e.title,
        subtitle: [e.host, e.mode, e.attendees ? `${e.attendees} attending` : ""].filter(Boolean).join(" · "),
        score: 68,
        reasons: ["Upcoming event on Unikbiz", e.mode === "Online" ? "Easy to join online" : "In-person networking"],
        href: `/event/${e.id}`,
      });
    }

    // Courses
    for (const c of courses.slice(0, 4)) {
      list.push({
        id: `co-${c.id}`,
        type: "course",
        cat: "learning",
        title: c.title,
        subtitle: [c.level, c.duration, c.rating ? `${c.rating}★` : ""].filter(Boolean).join(" · "),
        score: 65,
        reasons: ["Skill building for operators", "Available in Learning"],
        href: `/course/${c.id}`,
      });
    }

    /* One filter at the end rather than a guard at every push site: a
       recommendation for a switched-off section is never worth surfacing, and
       the "list your first product" nudge is a create prompt as well. */
    return list.filter((r) => {
      if (r.type === "product") return surfaces.products;
      if (r.type === "lead") return surfaces.requirements;
      if (r.type === "course") return surfaces.learning;
      if (r.id === "ai-product") return surfaces.productCreate;
      return true;
    });
  }, [
    surfaces,
    businesses,
    products,
    communities,
    events,
    courses,
    rfqs,
    userBusiness,
    profile,
    authUser?.id,
  ]);

  /* A chip whose section is gone would filter to an empty list. */
  const cats = CATS.filter(
    (c) =>
      (c.id !== "marketplace" || surfaces.products || surfaces.requirements) &&
      (c.id !== "learning" || surfaces.learning),
  );
  const shown = recs.filter((r) => !hidden[r.id] && (cat === "all" || r.cat === cat));

  function dismiss(id: string, msg: string) {
    setHidden((h) => ({ ...h, [id]: true }));
    toast(msg, "info");
  }

  return (
    <div className="space-y-4">
      <div className="card border-ai/20 bg-gradient-to-br from-ai/8 via-transparent to-brand/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-ai" />
            {/* "Tuned from your live data" is our vocabulary, not the
                reader's — it describes our pipeline rather than their
                benefit. This says who these are and why they appeared. */}
            <p className="text-[13px] font-bold">Picked for your business</p>
          </div>
          <Link href="/profile" className={btn("soft", "sm")}>
            Improve profile
          </Link>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {signals.map((s) => (
            <Chip key={s} className="bg-card font-semibold text-ink-2">
              {s}
            </Chip>
          ))}
        </div>
      </div>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {cats.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold whitespace-nowrap transition",
              cat === c.id ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {shown.map((r) => (
          <RecCard
            key={r.id}
            rec={r}
            open={!!why[r.id]}
            onWhy={() => setWhy((w) => ({ ...w, [r.id]: !w[r.id] }))}
            onDismiss={dismiss}
            onAction={() => router.push(r.href)}
          />
        ))}
        {shown.length === 0 && (
          <EmptyState
            title="Nothing here yet"
            description="When more businesses, products, communities and events are live, picks appear here. Complete your business profile to personalize."
            action={
              <Link href="/profile" className={btn("primary", "sm")}>
                Complete business profile
              </Link>
            }
          />
        )}
      </div>

      <div className="flex items-center gap-2 rounded-xl bg-card-2 px-3 py-2.5 text-[12px] text-ink-3">
        <Rocket className="size-4 shrink-0 text-brand" />
        Recommendations use your city, category and real directory data — not demo placeholders.
      </div>
    </div>
  );
}

function RecCard({
  rec,
  open,
  onWhy,
  onDismiss,
  onAction,
}: {
  rec: Rec;
  open: boolean;
  onWhy: () => void;
  onDismiss: (id: string, msg: string) => void;
  onAction: () => void;
}) {
  const meta = TYPE_META[rec.type];
  const Icon = meta.icon;
  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", meta.cls)}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={cn("font-semibold", meta.cls)}>{meta.label}</Chip>
            {rec.score != null && (
              /* An "88% match" is a number nobody can check and nobody asked
                 for — precision implying a rigour the score does not have.
                 Three plain bands say the same useful thing honestly. */
              <Chip className="bg-success/10 font-bold text-success">
                {rec.score >= 80 ? "Strong match" : rec.score >= 55 ? "Good match" : "Worth a look"}
              </Chip>
            )}
          </div>
          <p className="mt-1.5 text-[14px] font-bold leading-snug">{rec.title}</p>
          <p className="text-[12px] text-ink-3">{rec.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => onDismiss(rec.id, "Hidden — fewer like this")}
          aria-label="Hide"
          className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3 transition hover:bg-card-2 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={onWhy}
        className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3 transition hover:text-ink"
      >
        <HelpCircle className="size-3.5" /> Why am I seeing this?{" "}
        <ArrowRight className={cn("size-3 transition-transform", open && "rotate-90")} />
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5 rounded-xl bg-card-2 p-3">
          {rec.reasons.map((why) => (
            <li key={why} className="flex gap-2 text-[12px] text-ink-2">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ai" /> {why}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onAction} className={btn("primary", "sm")}>
          {meta.action} <ArrowRight className="size-3.5" />
        </button>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => toast("Thanks — we’ll show more like this", "ai")}
            aria-label="Interested"
            className="flex size-8 items-center justify-center rounded-full text-ink-3 transition hover:bg-success/10 hover:text-success"
          >
            <ThumbsUp className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onDismiss(rec.id, "Got it — fewer like this")}
            aria-label="Not interested"
            className="flex size-8 items-center justify-center rounded-full text-ink-3 transition hover:bg-danger/10 hover:text-danger"
          >
            <ThumbsDown className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
