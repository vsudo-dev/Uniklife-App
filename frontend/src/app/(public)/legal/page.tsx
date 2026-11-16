import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONTACT, LEGAL_DOC_LIST } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "Legal",
  description: "Uniklife policies: terms, privacy, cancellation & refunds, and FAQ.",
  alternates: { canonical: "/legal" },
};

const HREF: Record<string, string> = {
  terms: "/terms",
  privacy: "/privacy",
  refund: "/refund",
  faq: "/faq",
};

export default function LegalHubPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Legal</p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
        Legal & policies
      </h1>
      <p className="mt-2 text-[14px] text-ink-2">
        Everything that governs your use of Uniklife on the web and in our mobile apps.
      </p>

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {LEGAL_DOC_LIST.map((doc) => (
          <Link
            key={doc.slug}
            href={HREF[doc.slug]}
            className="rounded-2xl border border-line bg-card p-4 transition hover:border-brand/40"
          >
            <p className="text-[15px] font-bold">{doc.title}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{doc.summary}</p>
            <p className="mt-2 text-[11px] text-ink-3">Last updated: {doc.updated}</p>
          </Link>
        ))}
      </div>

      <Link
        href="/delete-account"
        className="mt-3 block rounded-2xl border border-line bg-card p-4 transition hover:border-brand/40"
      >
        <p className="text-[15px] font-bold">Delete your account</p>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
          How to permanently delete your account and data, in-app or by email.
        </p>
      </Link>

      <div className="mt-8 rounded-2xl border border-line bg-card p-4">
        <p className="text-[13px] font-bold">Contact</p>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
          {LEGAL_CONTACT.company} · {LEGAL_CONTACT.country}
        </p>
        <p className="text-[13px] leading-relaxed text-ink-2">
          Support & grievances: {LEGAL_CONTACT.email}
        </p>
        <p className="text-[13px] leading-relaxed text-ink-2">Website: {LEGAL_CONTACT.website}</p>
      </div>
    </div>
  );
}
