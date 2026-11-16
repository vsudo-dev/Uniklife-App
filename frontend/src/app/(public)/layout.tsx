import Link from "next/link";
import { Wordmark } from "@/components/layout/logo";

/*
  Public policy shell — no auth, no app chrome. These pages are the stable
  URLs submitted to Google Play / App Store review (privacy, terms, refund,
  faq, legal), so they must render for signed-out visitors and crawlers.
*/

const FOOTER_LINKS = [
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "Terms", href: "/terms" },
  { label: "Privacy", href: "/privacy" },
  { label: "Refunds", href: "/refund" },
  { label: "FAQ", href: "/faq" },
  { label: "Delete account", href: "/delete-account" },
  { label: "Legal", href: "/legal" },
] as const;

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
          <Link href="/" aria-label="Uniklife home">
            <Wordmark />
          </Link>
          <Link
            href="/login"
            className="rounded-full bg-brand px-4 py-1.5 text-[12.5px] font-bold text-white transition hover:opacity-90"
          >
            Open Uniklife
          </Link>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-line py-6">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-4 text-[12px] text-ink-3">
          <span className="font-medium">© 2026 Uniklife</span>
          <span aria-hidden>·</span>
          {FOOTER_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="font-medium transition hover:text-ink">
              {l.label}
            </Link>
          ))}
        </div>
      </footer>
    </div>
  );
}
