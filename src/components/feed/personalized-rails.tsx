"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Building2,
  CalendarDays,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import {
  loadUserPersonalization,
  type PersonalizationHints,
} from "@/lib/onboarding";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/** Permanent (localStorage) dismiss key — per user so it never reappears after Dismiss. */
function personalizationDismissKey(userId: string) {
  return `ub-personalization-dismiss:${userId}`;
}

function readPersonalizationDismissed(userId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(personalizationDismissKey(userId)) === "1";
  } catch {
    return false;
  }
}

function writePersonalizationDismissed(userId: string) {
  try {
    window.localStorage.setItem(personalizationDismissKey(userId), "1");
    // Clear legacy session flag if present
    window.sessionStorage.removeItem("ub-personalization-dismiss");
  } catch {
    /* private mode / quota */
  }
}

/**
 * First-login personalization strip on Home.
 * Once the user dismisses it, it never shows again for that account (localStorage).
 */
export function PersonalizedRails({ forceShow }: { forceShow?: boolean }) {
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const [hints, setHints] = useState<PersonalizationHints | null>(null);
  // Start dismissed when storage already says so (avoids flash on remount).
  const [dismissed, setDismissed] = useState(() =>
    authUser?.id ? readPersonalizationDismissed(authUser.id) : false,
  );

  useEffect(() => {
    if (!authUser?.id) {
      setDismissed(false);
      setHints(null);
      return;
    }
    // Permanent dismiss always wins — forceShow only helps the first post-onboarding view.
    if (readPersonalizationDismissed(authUser.id)) {
      setDismissed(true);
      return;
    }
    setDismissed(false);
    void loadUserPersonalization(authUser.id).then(setHints);
  }, [authUser?.id]);

  // forceShow is unused for re-showing after dismiss; keep prop for call-site compat.
  void forceShow;

  if (dismissed || !hints || !hints.feedTopics?.length) return null;

  const name = profile.name?.split(/\s+/)[0] || "there";
  const uid = authUser?.id;

  const rails: {
    title: string;
    href: string;
    icon: typeof Store;
    items: string[];
    tone: string;
  }[] = [
    {
      title: "Your feed",
      href: "/home",
      icon: Sparkles,
      items: (hints.feedTopics || []).slice(0, 5),
      tone: "text-brand bg-brand/10",
    },
    {
      title: "Marketplace",
      href: "/marketplace",
      icon: Store,
      items: (hints.marketplaceFocus || []).map(labelize).slice(0, 5),
      tone: "text-market bg-market/10",
    },
    {
      title: "Communities",
      href: "/communities",
      icon: Users,
      items: (hints.communityTags || []).slice(0, 4),
      tone: "text-community bg-community/10",
    },
    {
      title: "Events",
      href: "/events",
      icon: CalendarDays,
      items: (hints.eventTags || []).map(labelize).slice(0, 4),
      tone: "text-events bg-events/10",
    },
    {
      title: "Learning",
      href: "/learning",
      icon: BookOpen,
      items: (hints.learningTopics || []).slice(0, 4),
      tone: "text-learn bg-learn/10",
    },
    {
      title: "AI assistant",
      href: "/ai",
      icon: Building2,
      items: (hints.aiSuggestions || []).slice(0, 4),
      tone: "text-ai bg-ai/10",
    },
  ];

  return (
    <section className="overflow-hidden rounded-[18px] border border-line bg-gradient-to-br from-brand/[0.055] via-card to-ai/[0.035] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.1em] text-brand uppercase">
            Personalized for you
          </p>
          <h2 className="mt-1 text-[16px] font-extrabold tracking-tight text-ink sm:text-[17px]">
            Welcome{name !== "there" ? `, ${name}` : ""} — your business space is ready
          </h2>
          <p className="mt-1 max-w-lg text-[12.5px] leading-relaxed text-ink-3">
            Ranked from your onboarding: industry posts, suppliers, local communities, events,
            courses and AI guidance.
          </p>
        </div>
        <button
          type="button"
          className="-mx-2 inline-flex min-h-8 items-center rounded-lg px-2 text-[11px] font-semibold text-ink-3 transition hover:bg-card-2/70 hover:text-ink"
          onClick={() => {
            setDismissed(true);
            if (uid) writePersonalizationDismissed(uid);
          }}
        >
          Dismiss
        </button>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {rails.map((r) => {
          if (!r.items.length) return null;
          const Icon = r.icon;
          return (
            <Link
              key={r.title}
              href={r.href}
              className="group rounded-[14px] border border-line bg-card/90 p-3 transition hover:border-brand/25 hover:shadow-soft"
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex size-8 items-center justify-center rounded-[10px]",
                    r.tone,
                  )}
                >
                  <Icon className="size-3.5" strokeWidth={2.1} />
                </span>
                <p className="text-[13px] font-bold tracking-tight text-ink group-hover:text-brand">
                  {r.title}
                </p>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {r.items.map((item) => (
                  <span
                    key={item}
                    className="rounded-full bg-card-2 px-2 py-0.5 text-[10.5px] font-semibold text-ink-2"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function labelize(s: string) {
  return s
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
