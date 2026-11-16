"use client";

import { supabase } from "@/lib/supabase/client";

/**
 * Edit history for a post (Facebook "View edit history" / X "Last edited").
 *
 * Rows come from post_edits (0269), written by a trigger on every text or media
 * edit, readable by anyone who can read the post. If the migration is not
 * applied yet the table does not exist; that is reported as `available: false`
 * so the UI shows a plain "Edited" label and no error.
 */
export type PostVersionMedia = { kind: string; url: string; label?: string | null };

export type PostVersion = {
  id: string;
  text: string;
  media: PostVersionMedia[];
  /** When this version started being the live one. */
  at: string | null;
  current: boolean;
};

type Row = Record<string, unknown>;

function toMedia(raw: unknown): PostVersionMedia[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is Row => !!m && typeof m === "object")
    .map((m) => ({
      kind: String(m.kind ?? "image"),
      url: String(m.url ?? ""),
      label: (m.label as string | null) ?? null,
    }))
    .filter((m) => m.url);
}

/**
 * Versions newest first. The current version (passed in, since the caller
 * already has it) is on top; each stored edit is the version it replaced.
 */
export async function fetchPostHistory(
  postId: string,
  current: { text: string; media: PostVersionMedia[]; editedAt: string | null },
): Promise<{ versions: PostVersion[]; available: boolean }> {
  const sb = supabase;
  const top: PostVersion = {
    id: "current",
    text: current.text,
    media: current.media,
    at: current.editedAt,
    current: true,
  };
  if (!sb || !/^[0-9a-f-]{36}$/i.test(postId)) return { versions: [top], available: false };

  const [edits, post] = await Promise.all([
    sb
      .from("post_edits")
      .select("id, previous_text, previous_media, created_at")
      .eq("post_id", postId)
      .order("created_at", { ascending: false })
      .limit(50),
    sb.from("posts").select("created_at").eq("id", postId).maybeSingle(),
  ]);
  if (edits.error) {
    // Table missing (0269 not applied) or not readable: plain "Edited", no error.
    return { versions: [top], available: false };
  }

  const rows = (edits.data ?? []) as Row[];
  const createdAt = (post.data as Row | null)?.created_at as string | undefined;
  /* Each row holds the text that was replaced at created_at. That version went
     live at the previous (older) edit, or at publication for the oldest one. */
  const older: PostVersion[] = rows.map((r, i) => ({
    id: String(r.id),
    text: String(r.previous_text ?? ""),
    media: toMedia(r.previous_media),
    at: (rows[i + 1]?.created_at as string | undefined) ?? createdAt ?? null,
    current: false,
  }));
  return { versions: [top, ...older], available: true };
}
