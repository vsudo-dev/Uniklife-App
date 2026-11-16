/**
 * Three dots, breathing out of phase.
 *
 * The universal "someone is writing" signal — WhatsApp, iMessage, Messenger all
 * draw it, so it needs no label and no explanation. It exists here because the
 * agent threads reply after a real pause: without it, several seconds pass with
 * nothing on screen and the conversation reads as broken rather than busy.
 *
 * Animation lives in globals.css (`ub-typing-dot`) rather than inline styles so
 * it respects `prefers-reduced-motion` in one place — where the dots stop
 * bouncing and simply hold at a legible opacity.
 */
export function TypingDots({ className }: { className?: string }) {
  return (
    <span
      className={className}
      role="status"
      aria-label="Typing"
      style={{ display: "inline-flex", alignItems: "center", gap: "0.28rem" }}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="ub-typing-dot"
          style={{ animationDelay: `${i * 160}ms` }}
          aria-hidden
        />
      ))}
    </span>
  );
}

/**
 * The dots sitting in the thread where the reply will appear.
 *
 * Deliberately shaped as an incoming bubble: the message that follows takes the
 * same place and the same corners, so the reply grows out of the indicator
 * instead of appearing somewhere else on screen.
 */
export function TypingBubble() {
  return (
    <div className="ub-msg-bubble-them max-w-[min(100%,20.5rem)] px-4 py-3">
      <TypingDots />
    </div>
  );
}
