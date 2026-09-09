"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  Gift,
  IndianRupee,
  Loader2,
  Scale,
  Sparkles,
  Users,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  formatInr,
  rememberRefCode,
  resolveInviteCode,
  type ReferralProgramSettings,
} from "@/lib/referrals";
import { cn } from "@/lib/utils";

/**
 * Public “end page” for invite links — artistic, conversion-focused.
 * Stores ref code for signup attribution.
 */
export function InviteLanding({ code }: { code: string }) {
  const [loading, setLoading] = useState(true);
  const [referrerName, setReferrerName] = useState("A Uniklife member");
  const [resolvedCode, setResolvedCode] = useState(code.toUpperCase());
  const [settings, setSettings] = useState<ReferralProgramSettings | null>(null);

  useEffect(() => {
    let active = true;
    void resolveInviteCode(code).then((res) => {
      if (!active) return;
      setReferrerName(res.referrerName);
      setResolvedCode(res.code || code.toUpperCase());
      setSettings(res.settings);
      if (res.code) rememberRefCode(res.code);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [code]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Opening invite…
      </div>
    );
  }

  const s = settings!;
  const signupHref = `/signup?ref=${encodeURIComponent(resolvedCode)}&next=${encodeURIComponent("/home")}`;

  return (
    <div className="mx-auto max-w-lg space-y-5 px-1 sm:px-0">
      {/* Hero */}
      <section className="card relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-events/20 via-brand/10 to-gold/15" />
        <div className="pointer-events-none absolute -right-10 top-0 size-48 rounded-full bg-brand/15 blur-3xl" />
        <div className="relative space-y-4 px-5 py-8 text-center sm:px-8 sm:py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-card/90 px-3 py-1 text-[11px] font-bold text-events shadow-soft">
            <Gift className="size-3.5" /> Personal invite
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            {s.endPageTitle}
          </h1>
          <p className="text-[14px] leading-relaxed text-ink-2">
            <strong className="text-ink">{referrerName}</strong> invited you to Uniklife.
            {s.endPageBody ? ` ${s.endPageBody}` : null}
          </p>
          <p className="font-mono text-[12px] font-bold text-brand">Code · {resolvedCode}</p>
          <Link href={signupHref} className={cn(btn("primary", "md"), "inline-flex min-h-11 w-full justify-center sm:w-auto sm:px-8")}>
            {s.endPageCta}
          </Link>
          <p className="text-[12px] text-ink-3">
            Already on Uniklife?{" "}
            <Link
              href={`/login?ref=${encodeURIComponent(resolvedCode)}&next=/home`}
              className="font-semibold text-brand hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </section>

      {/* What they offer / you get */}
      <section className="space-y-2">
        <h2 className="px-1 text-[13px] font-bold">What you unlock with this invite</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Perk
            icon={Gift}
            title="Your welcome gift"
            body={s.inviteeBonusLabel}
          />
          <Perk
            icon={IndianRupee}
            title="They earn when you activate"
            body={`${formatInr(s.perActivatedInr)} + ${s.defaultGiftLabel}`}
          />
          <Perk
            icon={Building2}
            title="Business OS"
            body="Catalogue, CRM, communities, learning"
          />
          <Perk
            icon={Users}
            title="Trusted network"
            body="Verified founders & buyers across India"
          />
        </div>
      </section>

      <section className="card space-y-3 p-4">
        <p className="flex items-center gap-2 text-[13px] font-bold">
          <Sparkles className="size-4 text-gold" /> How it works
        </p>
        <ol className="space-y-2 text-[12px] text-ink-2">
          <li className="flex gap-2">
            <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
            Create your free account with this invite link
          </li>
          <li className="flex gap-2">
            <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
            Claim your welcome gift ({s.inviteeBonusLabel})
          </li>
          <li className="flex gap-2">
            <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
            Activate your business profile — {referrerName.split(" ")[0]} earns their reward
          </li>
        </ol>
      </section>

      <footer className="flex flex-wrap items-center justify-center gap-3 pb-6 text-[11px] text-ink-3">
        <Link href={s.termsPath} className="inline-flex items-center gap-1 font-semibold hover:text-brand">
          <Scale className="size-3" /> Terms & conditions
        </Link>
        <span aria-hidden>·</span>
        <Link href={s.privacyPath} className="font-semibold hover:text-brand">
          Privacy
        </Link>
      </footer>
    </div>
  );
}

function Perk({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof Gift;
  title: string;
  body: string;
}) {
  return (
    <div className="card flex gap-3 p-3.5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-events/10 text-events">
        <Icon className="size-4.5" />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-bold">{title}</p>
        <p className="text-[12px] leading-snug text-ink-3">{body}</p>
      </div>
    </div>
  );
}
