import { cmsBodyToHtml } from "@/lib/cms";
import type { LegalDoc } from "@/lib/legal-content";
import { cn } from "@/lib/utils";

/* Server-rendered policy article — same prose styling as CmsContentPage,
   but with content baked into the build (no DB round-trip, never 404s). */
export function LegalArticle({ doc }: { doc: LegalDoc }) {
  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
        {doc.kind === "legal" ? "Legal" : "Help"}
      </p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{doc.title}</h1>
      <p className="mt-2 text-[14px] text-ink-2">{doc.summary}</p>
      <p className="mt-2 text-[11px] text-ink-3">Last updated: {doc.updated}</p>
      <div
        className={cn(
          "mt-8 space-y-3 text-[14px] leading-relaxed text-ink-2",
          "[&_h1]:text-xl [&_h1]:font-extrabold [&_h1]:text-ink",
          "[&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink",
          "[&_h3]:mt-4 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-ink",
          "[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5",
          "[&_strong]:text-ink",
          "[&_p]:text-ink-2",
        )}
        dangerouslySetInnerHTML={{ __html: cmsBodyToHtml(doc.body) }}
      />
    </article>
  );
}
