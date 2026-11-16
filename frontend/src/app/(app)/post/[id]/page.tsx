import type { Metadata } from "next";
import { cache } from "react";
import { PostPageClient } from "@/components/feed/post-page-client";
import { JsonLd } from "@/components/seo/json-ld";
import { absoluteFromSeo, articleJsonLd, fetchSeoSettings } from "@/lib/seo";
import { pageMetadataFromSeo } from "@/lib/seo-metadata";
import { supabase } from "@/lib/supabase/client";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/* Wrapped in React's per-request cache: generateMetadata and the page body
   both call it, which used to be two identical reads per render. */
const loadPostMeta = cache(loadPostMetaUncached);

async function loadPostMetaUncached(id: string) {
  if (!supabase || !id) return null;
  const { data } = await supabase
    .from("posts")
    .select(
      "id, text, kind, created_at, visibility, author:profiles!posts_author_id_fkey(name), media:post_media(url, position)",
    )
    .eq("id", id)
    .maybeSingle();
  return data as {
    id: string;
    text?: string;
    kind?: string;
    created_at?: string;
    visibility?: string;
    author?: { name?: string } | null;
    media?: { url?: string; position?: number }[] | null;
  } | null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const key = decodeURIComponent(id || "");
  const seo = await fetchSeoSettings();
  const post = await loadPostMeta(key);
  if (!post) {
    return pageMetadataFromSeo(seo, {
      title: "Post",
      path: `/post/${key}`,
      noIndex: true,
    });
  }
  const author = post.author?.name || "Uniklife member";
  const text = (post.text || "").trim();
  const title = text ? (text.length > 60 ? `${text.slice(0, 57)}…` : text) : `Post by ${author}`;
  const description = text
    ? text.slice(0, 280)
    : `${author} shared a ${post.kind || "update"} on Uniklife`;
  const media = [...(post.media || [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  const image = media[0]?.url;

  return pageMetadataFromSeo(seo, {
    title,
    description,
    path: `/post/${post.id}`,
    image,
    type: "article",
    noIndex: post.visibility != null && post.visibility !== "public",
    keywords: [author, post.kind, "post", "Uniklife", "business network"].filter(Boolean).join(", "),
  });
}

export default async function PostPage({ params }: Props) {
  const { id } = await params;
  const key = decodeURIComponent(id || "");
  const seo = await fetchSeoSettings();
  const post = await loadPostMeta(key);
  const author = post?.author?.name || "Member";
  const text = (post?.text || "").trim();
  const headline = text ? (text.length > 80 ? `${text.slice(0, 77)}…` : text) : `Post by ${author}`;
  const media = [...(post?.media || [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );

  return (
    <>
      {post ? (
        <JsonLd
          data={articleJsonLd(seo, {
            headline,
            description: text.slice(0, 500),
            url: absoluteFromSeo(seo, `/post/${post.id}`),
            image: media[0]?.url,
            authorName: author,
            datePublished: post.created_at,
          })}
        />
      ) : null}
      <PostPageClient postId={key} />
    </>
  );
}
