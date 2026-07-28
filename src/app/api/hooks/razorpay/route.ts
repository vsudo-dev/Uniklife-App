import { NextResponse } from "next/server";

/**
 * Razorpay's webhook, on unikbiz.com.
 *
 * WHY THIS EXISTS
 *
 * The handler itself lives in the payments-webhook edge function, which is the
 * right place for it: it runs with the service role and writes payment rows.
 * But its address is tbajavepfxxgncnfunvz.supabase.co, and a payment provider
 * should be pointed at a hostname you own — partly so it reads as yours in the
 * Razorpay dashboard, and mainly so the project reference is not baked into a
 * third party's configuration that someone has to remember to change later.
 *
 * Supabase can serve the whole project from a custom hostname, but that is a
 * paid add-on which is not currently on this account. This route gives the one
 * endpoint that genuinely needs a stable public address a home on unikbiz.com
 * today, at no cost, and keeps working unchanged if the add-on is added later.
 *
 * WHAT IT MUST NOT DO
 *
 * Razorpay signs the RAW request body. Parsing the JSON and re-serialising it
 * would change the bytes — key order, whitespace — and every signature check
 * downstream would fail. So the body is read as text and passed through byte for
 * byte, with the signature header alongside it. This route deliberately does no
 * validation of its own; payments-webhook verifies the signature with
 * RAZORPAY_WEBHOOK_SECRET, and doing it in two places would mean two things to
 * keep in step.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

export async function POST(req: Request) {
  if (!SUPABASE_URL) {
    return NextResponse.json({ error: "Supabase URL is not configured" }, { status: 500 });
  }

  // Raw bytes, untouched — see the note above about signing.
  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";

  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/payments-webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": signature,
        // The function is invoked with the anon key; it does its own signature
        // check and uses the service role internally.
        apikey: ANON_KEY,
        Authorization: `Bearer ${ANON_KEY}`,
      },
      body: raw,
    });
  } catch {
    /**
     * A 502 rather than a 200. Razorpay retries a failed delivery, and swallowing
     * a transport error here would turn a retryable blip into a payment that is
     * never recorded.
     */
    return NextResponse.json({ error: "Upstream unreachable" }, { status: 502 });
  }

  // Pass the upstream verdict straight back, so Razorpay's retry logic sees what
  // the handler actually decided rather than this hop's opinion of it.
  const text = await res.text();
  return new NextResponse(text, {
    status: res.status,
    headers: { "Content-Type": res.headers.get("Content-Type") ?? "application/json" },
  });
}

/** A GET is how people check the endpoint exists; make that answer useful. */
export async function GET() {
  return NextResponse.json(
    { ok: true, endpoint: "razorpay-webhook", method: "POST" },
    { status: 200 },
  );
}
