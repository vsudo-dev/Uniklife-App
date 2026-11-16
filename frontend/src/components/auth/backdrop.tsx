/**
 * Full-page auth atmosphere — continuous canvas (Linear / Stripe / Apple).
 * Three soft radial glows + low-opacity dot field. Seam dissolve is separate.
 */
export function AuthBackdrop() {
  return (
    <div aria-hidden className="ub-auth-backdrop pointer-events-none absolute inset-0 overflow-hidden">
      {/* Base off-white lift */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#FCFCFD] via-[#F8FAFC] to-white dark:from-bg dark:via-bg dark:to-card" />

      {/* Soft brand wash — never a hard panel fill */}
      <div className="absolute inset-0 bg-gradient-to-br from-brand/[0.07] via-transparent to-ai/[0.05]" />

      {/* Three overlapping ambient radials (blue · purple · white fog) */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            "radial-gradient(ellipse 55% 50% at 28% 42%, color-mix(in srgb, var(--brand) 16%, transparent) 0%, transparent 68%)",
            "radial-gradient(ellipse 48% 45% at 52% 38%, color-mix(in srgb, #7c3aed 12%, transparent) 0%, transparent 65%)",
            "radial-gradient(ellipse 50% 55% at 72% 48%, color-mix(in srgb, var(--card) 70%, transparent) 0%, transparent 70%)",
          ].join(", "),
        }}
      />

      {/* Extra soft blue near the desktop join */}
      <div
        className="absolute top-[12%] left-[54%] hidden size-[min(520px,46vw)] -translate-x-1/2 rounded-full bg-brand/[0.08] blur-[72px] lg:block"
      />
      <div
        className="absolute top-[22%] left-[48%] hidden size-[min(420px,36vw)] -translate-x-1/2 rounded-full bg-ai/[0.07] blur-[64px] lg:block"
      />
      <div
        className="absolute top-[8%] right-[8%] hidden size-[min(380px,30vw)] rounded-full bg-white/50 blur-[80px] dark:bg-card/40 lg:block"
      />

      {/* Dot grid ~18% — city lights, soft mask */}
      <div
        className="absolute inset-0 opacity-[0.18] [mask-image:radial-gradient(ellipse_72%_68%_at_34%_44%,black,transparent)]"
        style={{
          backgroundImage: "radial-gradient(currentColor 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          color: "var(--color-brand, #2563EB)",
        }}
      />

      {/* Gentle top/bottom vignette */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#FCFCFD]/80 via-transparent to-white/40 dark:from-bg/50 dark:to-transparent" />
    </div>
  );
}
