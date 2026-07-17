import { fetchSeoSettings } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** AI-oriented site map (https://llmstxt.org) — ChatGPT, Claude, Gemini, etc. */
export async function GET() {
  const seo = await fetchSeoSettings();
  const body = seo.llmsTxt?.trim() || `# ${seo.siteName}\n\n${seo.description}\n`;

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
