/**
 * The IndexNow ownership proof.
 *
 * IndexNow will not accept submissions for a host until it can fetch this file and see
 * the same key that was sent with the request — that is the whole authentication model.
 * Serving it from the app rather than a static file means the key lives in one place
 * (SEO settings) and rotating it needs no redeploy.
 *
 * The key is deliberately not a secret. It proves control of the domain, nothing more;
 * anyone can read it, and the worst an attacker can do with it is ask search engines to
 * recrawl pages that are already public.
 */
import { NextResponse } from "next/server";
import { fetchSeoSettings } from "@/lib/seo";

/*
 * Read fresh every time rather than cached for an hour.
 *
 * A cached response here is uniquely damaging: IndexNow compares this file against the
 * key sent with each submission, so an hour of staleness after a rotation is an hour of
 * rejected submissions. It also makes a misconfiguration sticky — this route served a
 * cached 404 for an hour after the underlying problem was fixed, which is exactly the
 * failure this avoids. The cost is one indexed lookup on a file fetched a few times a day.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const seo = await fetchSeoSettings();
  const key = (seo as unknown as Record<string, unknown>).indexNowKey;

  // No key configured means IndexNow is off. A 404 is the honest answer — serving an
  // empty file would let submissions be attempted and rejected, silently. Explicitly
  // uncacheable, so configuring the key takes effect on the next request.
  if (typeof key !== "string" || !key) {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  }

  return new NextResponse(key, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      // Short enough that a rotated key propagates in minutes, long enough that repeat
      // verification fetches do not each hit the database.
      "cache-control": "public, max-age=300",
    },
  });
}
