import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_CONTACT } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "Delete your account",
  description: "How to delete your Uniklife account and what happens to your data.",
  alternates: { canonical: "/delete-account" },
};

/* Public data-deletion page — the URL submitted in Google Play's Data Safety
   form. Must explain how to delete the account and what data is removed. */
export default function DeleteAccountPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Account</p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
        Delete your Uniklife account
      </h1>
      <p className="mt-2 text-[14px] text-ink-2">
        You can permanently delete your account and associated data at any time. Deletion
        completes within 30 days of your request.
      </p>

      <div className="mt-8 space-y-4 text-[14px] leading-relaxed text-ink-2">
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="text-base font-bold text-ink">Option 1 — In the app or on the web</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Sign in to Uniklife (mobile app or app.uniklife.com).</li>
            <li>
              Open <strong className="text-ink">Settings → Security &amp; privacy</strong>.
            </li>
            <li>
              Choose <strong className="text-ink">Delete account</strong> and confirm.
            </li>
          </ol>
        </section>

        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="text-base font-bold text-ink">Option 2 — By email</h2>
          <p className="mt-2">
            Write to <strong className="text-ink">{LEGAL_CONTACT.email}</strong> from your
            registered email address with the subject &quot;Delete my account&quot;. We verify the
            request and start deletion.
          </p>
        </section>

        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="text-base font-bold text-ink">What gets deleted</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Your account, profile, and login credentials.</li>
            <li>Your posts, comments, messages, listings, and uploaded media.</li>
            <li>Your settings, preferences, and activity history.</li>
          </ul>
          <p className="mt-3">
            Some records are kept only as long as the law requires — for example tax invoices for
            paid subscriptions and records needed to resolve ongoing disputes. Details are in our{" "}
            <Link href="/privacy" className="font-semibold text-brand">
              Privacy Policy
            </Link>
            .
          </p>
        </section>

        <p className="text-[13px] text-ink-3">
          Deletion is permanent and cannot be undone. If you only want a break, you can simply sign
          out, or adjust your visibility in Settings instead.
        </p>
      </div>
    </div>
  );
}
