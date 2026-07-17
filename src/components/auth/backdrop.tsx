/* Full-page animated backdrop for the auth experience. Spans BOTH panels so the
   right side reads as part of one continuous scene (a soft shade blends the
   seam in the layout). Pure CSS — GPU transforms/opacity only. */
export function AuthBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* gradient mesh */}
      <div className="absolute inset-0 bg-gradient-to-br from-brand/14 via-transparent to-ai/12" />
      <div className="absolute inset-0 bg-gradient-to-t from-bg/40 via-transparent to-transparent lg:from-transparent" />

      <div className="animate-drift absolute -top-32 -left-24 size-[min(520px,80vw)] rounded-full bg-brand/20 blur-3xl" />
      <div
        className="animate-drift absolute top-1/4 left-[38%] size-[min(420px,70vw)] rounded-full bg-ai/18 blur-3xl"
        style={{ animationDelay: "-5s" }}
      />
      <div
        className="animate-drift absolute -bottom-40 left-[12%] size-[min(520px,75vw)] rounded-full bg-analytics/15 blur-3xl"
        style={{ animationDelay: "-9s" }}
      />
      <div
        className="animate-drift absolute -right-32 top-[8%] size-[min(420px,65vw)] rounded-full bg-events/10 blur-3xl"
        style={{ animationDelay: "-12s" }}
      />

      {/* rotating conic glow — desktop emphasis near the map */}
      <div
        className="animate-spin-slow absolute top-[22%] left-[18%] size-[min(640px,90vw)] rounded-full opacity-20 lg:opacity-25"
        style={{
          background:
            "conic-gradient(from 0deg, transparent, rgba(37,99,235,0.14), transparent 30%, rgba(124,58,237,0.12), transparent 65%)",
        }}
      />

      {/* dot grid — city lights */}
      <div
        className="absolute inset-0 opacity-[0.14] [mask-image:radial-gradient(ellipse_70%_65%_at_40%_45%,black,transparent)] lg:opacity-[0.16]"
        style={{
          backgroundImage: "radial-gradient(currentColor 1px, transparent 1px)",
          backgroundSize: "24px 24px",
          color: "var(--color-brand, #2563EB)",
        }}
      />

      {/* cinematic light sweep */}
      <div className="animate-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/[0.05] to-transparent" />
    </div>
  );
}
