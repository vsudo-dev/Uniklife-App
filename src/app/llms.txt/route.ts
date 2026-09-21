import { defaultLlmsTxt, fetchSeoSettings } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * llms.txt requires Markdown links, not prose with URLs in it.
 *
 * The body is admin-editable, and the copy that was saved into the DB listed
 * every URL as `- Directory: https://…`. Readable, and completely invisible to
 * a parser: llmstxt.org defines each section as a list of `[title](url)` links,
 * so validators reported the file as containing no links at all. Because the
 * stored value wins over the default, correcting the default alone would have
 * fixed nothing live.
 *
 * So the route checks the thing that actually matters — does this contain at
 * least one Markdown link — and falls back to the generated document when it
 * does not. Deliberately a shape check and not a length or emptiness check:
 * "someone typed something" was never the requirement.
 */
const MARKDOWN_LINK = /\[[^\]]+\]\(\s*(?:https?:\/\/|\/)[^)\s]+\s*\)/;

/** AI-oriented site map (https://llmstxt.org) — ChatGPT, Claude, Gemini, etc. */
export async function GET() {
  const seo = await fetchSeoSettings();
  const configured = seo.llmsTxt?.trim();
  const body =
    configured && MARKDOWN_LINK.test(configured)
      ? configured
      : defaultLlmsTxt((seo.siteUrl || "https://lms.uniklife.com").replace(/\/$/, ""));

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
