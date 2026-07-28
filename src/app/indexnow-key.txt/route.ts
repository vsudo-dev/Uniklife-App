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

export const revalidate = 3600;

export async function GET() {
  const seo = await fetchSeoSettings();
  const key = (seo as unknown as Record<string, unknown>).indexNowKey;

  // No key configured means IndexNow is off. A 404 is the honest answer — serving an
  // empty file would let submissions be attempted and rejected, silently.
  if (typeof key !== "string" || !key) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(key, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
