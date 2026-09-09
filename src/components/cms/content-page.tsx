"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "@/components/ui/icons";
import { cmsBodyToHtml, getCmsBySlug, type CmsDocument, type CmsKind } from "@/lib/cms";
import { cn } from "@/lib/utils";

export function CmsContentPage({ kind, slug }: { kind: string; slug: string }) {
  const [doc, setDoc] = useState<CmsDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const k = kind as CmsKind;
      const { data, error: err } = await getCmsBySlug(k, slug);
      if (!active) return;
      if (err) setError(err);
      else if (!data || data.status !== "published") setError("This page is not published or does not exist.");
      else setDoc(data);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [kind, slug]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading…
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-[15px] font-bold">Not found</p>
        <p className="mt-1 text-[13px] text-ink-3">{error ?? "Missing content"}</p>
        <Link href="/home" className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-brand">
          <ArrowLeft className="size-4" /> Back home
        </Link>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-2xl px-4 py-8 sm:py-10">
      <Link href="/home" className="mb-6 inline-flex items-center gap-1 text-[12px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-3.5" /> Home
      </Link>
      <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">{kind}</p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{doc.title}</h1>
      {doc.summary ? <p className="mt-2 text-[14px] text-ink-2">{doc.summary}</p> : null}
      {doc.published_at ? (
        <p className="mt-2 text-[11px] text-ink-3">
          {new Date(doc.published_at).toLocaleDateString(undefined, {
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
        </p>
      ) : null}
      {doc.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={doc.image_url}
          alt=""
          className="mt-6 aspect-[16/9] w-full rounded-2xl border border-line object-cover"
        />
      ) : null}
      <div
        className={cn(
          "mt-8 space-y-3 text-[14px] leading-relaxed text-ink-2",
          "[&_h1]:text-xl [&_h1]:font-extrabold [&_h1]:text-ink",
          "[&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink",
          "[&_h3]:mt-4 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-ink",
          "[&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5",
          "[&_code]:rounded [&_code]:bg-card-2 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[12px]",
          "[&_p]:text-ink-2",
        )}
        dangerouslySetInnerHTML={{ __html: cmsBodyToHtml(doc.body) }}
      />
    </article>
  );
}
