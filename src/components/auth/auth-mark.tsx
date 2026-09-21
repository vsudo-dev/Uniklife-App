import Link from "next/link";
import { Logo } from "@/components/layout/logo";

/**
 * The brand mark above the auth card.
 *
 * It replaces three different things that used to carry the branding: the
 * desktop-only logo inside `AuthCard`, the `MobileAuthHero` on small screens,
 * and the `LearningLoginShell`'s own wordmark on /login. One mark, one place,
 * every route and every size — so sign-in and sign-up are branded identically
 * rather than by whichever shell happened to render.
 *
 * It links home rather than to /login: from the login screen a link back to
 * the login screen does nothing, and somebody who landed here by mistake wants
 * the way out.
 */
export function AuthMark() {
  return (
    <div className="mb-6 flex justify-center sm:mb-7">
      <Link
        href="/"
        aria-label="Uniklife home"
        className="inline-flex items-center gap-2.5 rounded-2xl px-2 py-1 transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
      >
        <Logo size={40} />
        <span className="text-[1.05rem] font-extrabold tracking-[-0.03em] text-ink">
          Uniklife
        </span>
      </Link>
    </div>
  );
}
