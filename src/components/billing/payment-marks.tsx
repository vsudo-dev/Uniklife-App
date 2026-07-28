/**
 * Payment brand marks for checkout.
 *
 * Stylised, not official artwork: these are simple recognisable renderings in each
 * brand's colours, not the licensed logo files. That is a deliberate choice —
 * shipping the real assets means honouring each network's brand guidelines and
 * hosting their files, and a remote logo that fails to load leaves a blank space
 * where a customer is deciding whether to trust a payment form. Inline SVG in the
 * right colours communicates "we accept this" reliably and cannot 404.
 *
 * If you later want the official marks, they belong in /public as static files with
 * the usual attribution, and these components become <img> wrappers.
 *
 * Every mark is drawn to the same 40x24 box so a row of them lines up without
 * per-brand nudging.
 */

const BOX = "h-6 w-10 shrink-0 rounded-[4px]";

/** Visa — wordmark in Visa blue on white, the way it appears on a card. */
export function VisaMark() {
  return (
    <span
      className={`${BOX} grid place-items-center border border-line bg-white`}
      aria-label="Visa"
      title="Visa"
    >
      <span className="text-[10px] font-black italic tracking-tight text-[#1A1F71]">
        VISA
      </span>
    </span>
  );
}

/** Mastercard — the two interlocking circles. */
export function MastercardMark() {
  return (
    <span
      className={`${BOX} grid place-items-center border border-line bg-white`}
      aria-label="Mastercard"
      title="Mastercard"
    >
      <svg viewBox="0 0 32 20" className="h-4 w-6" aria-hidden focusable="false">
        <circle cx="12" cy="10" r="7" fill="#EB001B" />
        <circle cx="20" cy="10" r="7" fill="#F79E1B" />
        {/* The overlap reads as a third colour on the real mark. */}
        <path
          d="M16 4.2a7 7 0 000 11.6 7 7 0 000-11.6z"
          fill="#FF5F00"
        />
      </svg>
    </span>
  );
}

/** RuPay — India's domestic network; wordmark in its green and orange. */
export function RupayMark() {
  return (
    <span
      className={`${BOX} grid place-items-center border border-line bg-white`}
      aria-label="RuPay"
      title="RuPay"
    >
      <span className="text-[9px] font-black tracking-tight">
        <span className="text-[#097A3D]">Ru</span>
        <span className="text-[#F47216]">Pay</span>
      </span>
    </span>
  );
}

/** UPI — the wordmark, in the scheme's green and orange. */
export function UpiMark() {
  return (
    <span
      className={`${BOX} grid place-items-center border border-line bg-white`}
      aria-label="UPI"
      title="UPI"
    >
      <span className="text-[9px] font-black tracking-tight">
        <span className="text-[#097A3D]">U</span>
        <span className="text-[#F47216]">P</span>
        <span className="text-[#0B4F9C]">I</span>
      </span>
    </span>
  );
}

/** Google Pay — the four-colour G, same geometry as the sign-in mark. */
export function GooglePayMark() {
  return (
    <span
      className={`${BOX} grid place-items-center border border-line bg-white`}
      aria-label="Google Pay"
      title="Google Pay"
    >
      <svg viewBox="0 0 48 48" className="h-3.5 w-3.5" aria-hidden focusable="false">
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span className="ml-0.5 text-[8px] font-bold text-ink-2">Pay</span>
    </span>
  );
}

/**
 * A bank, as an initial badge in its own colour.
 *
 * Banks are shown as marks rather than names because a row of full names does not
 * fit and truncating them ("HDFC Ban…") looks broken. The colours are each bank's
 * primary so they are recognisable at a glance.
 */
export function BankMark({ short, color }: { short: string; color: string }) {
  return (
    <span
      className={`${BOX} grid place-items-center border border-line bg-white`}
      aria-label={short}
      title={short}
    >
      <span className="text-[9px] font-black tracking-tight" style={{ color }}>
        {short}
      </span>
    </span>
  );
}

/** The banks named most often at Indian checkout. */
export const BANKS = [
  { short: "HDFC", color: "#004C8F" },
  { short: "SBI", color: "#22409A" },
  { short: "ICICI", color: "#AE282E" },
  { short: "AXIS", color: "#97144D" },
] as const;

/**
 * The full accepted-methods row.
 *
 * Sits under the pay button rather than above it: it is reassurance, not a choice —
 * the actual method is picked inside Razorpay's own sheet. Putting it where a
 * selector would go invites people to try tapping it.
 */
export function AcceptedMethods() {
  return (
    <div className="space-y-2">
      <p className="text-center text-[10px] font-semibold uppercase tracking-wide text-ink-3">
        Accepted
      </p>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <VisaMark />
        <MastercardMark />
        <RupayMark />
        <UpiMark />
        <GooglePayMark />
        {BANKS.map((b) => (
          <BankMark key={b.short} short={b.short} color={b.color} />
        ))}
      </div>
      <p className="text-center text-[10px] text-ink-3">
        Cards, UPI, wallets and net banking from 50+ banks
      </p>
    </div>
  );
}
