/**
 * The signature element: a requirement on the desk, with quotations dealing in
 * beneath it and one of them stamped.
 *
 * WHY THIS IS THE HERO. Every B2B landing page opens with a headline over a
 * gradient. This audience — traders, manufacturers and service businesses
 * across Andhra Pradesh and Telangana — already runs on quotations: you send a
 * requirement out, sealed quotes come back on letterhead, you compare and award
 * one. Showing that ritual says what Uniklife is faster than a sentence can, in
 * a vernacular the reader already owns.
 *
 * The money is the typography. Figures are set large in tabular numerals with
 * Indian digit grouping, because ₹6,65,000 is more persuasive to a business
 * owner than any adjective available.
 *
 * Server component. The dealing motion is CSS driven by scroll position; the
 * numbers and text are in the HTML whether or not any of it runs.
 */

import { BadgeCheck, FileText } from "@/components/ui/icons";

const QUOTES = [
  { ref: "Q-1042", who: "Sri Balaji Garments", total: "₹6,10,000", lead: "12 days", won: false },
  { ref: "Q-1043", who: "Vasavi Uniforms", total: "₹5,94,500", lead: "15 days", won: true },
  { ref: "Q-1044", who: "Nandini Textiles", total: "₹6,42,000", lead: "9 days", won: false },
];

export function QuoteDesk() {
  return (
    <div className="lp-desk mx-auto w-full max-w-lg">
      {/* The requirement. Ink on paper, amber where the money is. */}
      <div className="lp-paper lp-rise relative z-10 p-4 sm:p-5">
        <div className="flex items-center gap-1.5">
          <FileText className="size-3.5 text-[#b45309]" />
          <span className="text-[10px] font-extrabold tracking-[0.14em] text-[#b45309] uppercase">
            Requirement · open
          </span>
          <span className="ml-auto text-[10.5px] font-semibold text-slate-500">
            Vijayawada
          </span>
        </div>

        <p className="mt-2.5 text-[16px] leading-snug font-extrabold tracking-tight text-slate-900 sm:text-[19px]">
          Bulk uniform stitching contract
        </p>

        <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <span>
            <span className="block text-[9.5px] font-bold tracking-[0.1em] text-slate-400 uppercase">
              Budget
            </span>
            <span className="lp-money block text-[26px] text-slate-900 sm:text-[32px]">
              ₹6,65,000
            </span>
          </span>
          <span>
            <span className="block text-[9.5px] font-bold tracking-[0.1em] text-slate-400 uppercase">
              Quantity
            </span>
            <span className="lp-money block text-[18px] text-slate-700 sm:text-[21px]">
              360 sets
            </span>
          </span>
          <span>
            <span className="block text-[9.5px] font-bold tracking-[0.1em] text-slate-400 uppercase">
              Closes
            </span>
            <span className="lp-money block text-[18px] text-slate-700 sm:text-[21px]">
              25 days
            </span>
          </span>
        </div>
      </div>

      {/* Quotations, dealt. */}
      <div className="-mt-2 space-y-2 px-2 sm:px-4">
        {QUOTES.map((q) => (
          <div
            key={q.ref}
            className="lp-quote lp-paper relative flex items-center gap-3 p-3 sm:p-3.5"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-black text-slate-500">
              {q.who.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1">
                <span className="truncate text-[12px] font-bold text-slate-900">{q.who}</span>
                <BadgeCheck className="size-3 shrink-0 text-emerald-600" />
              </span>
              <span className="block text-[10px] text-slate-500">
                {q.ref} · {q.lead} lead time
              </span>
            </span>
            <span className="lp-money shrink-0 text-[15px] text-slate-900 sm:text-[17px]">
              {q.total}
            </span>
            {q.won && (
              <span className="lp-stamp absolute -top-2 -right-2 bg-white/85 px-2 py-0.5 text-[9px] font-black uppercase">
                Awarded
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
