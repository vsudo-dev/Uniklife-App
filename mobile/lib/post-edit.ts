/**
 * Post editing — load, save, live patch, and edit history.
 *
 * Mirrors the web flow (frontend/src/lib/store.ts editPost + lib/post-edits.ts):
 *   - the composer (app/create/post.tsx?edit=<id>) loads the post with
 *     loadPostForEdit and saves with savePostEdit;
 *   - the saved result is broadcast with emitPostEdited, and every mounted
 *     PostCard for that id (feed, profile, post page) picks it up through
 *     usePostEditPatch — the edit shows in place without a refetch;
 *   - fetchPostHistory reads post_edits (0269), falling back to "no history"
 *     when the table is not there yet.
 *
 * Only a text or media change is an EDIT (stamps edited_at, which makes the
 * 0269 trigger record the previous version). An audience-only change saves
 * quietly with no "Edited" label. Likes, comments and created_at are never
 * touched.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import { fetchPostById } from "@/lib/feed";
import type { FeedPost, Poll, PostMedia } from "@/lib/types";
import type { Visibility } from "@/lib/composer";

const UUID = /^[0-9a-f-]{36}$/i;

export type EditablePost = FeedPost & { visibility: Visibility };

/** The post plus its audience (the feed shape does not carry visibility). */
export async function loadPostForEdit(id: string): Promise<EditablePost | null> {
  if (!supabase || !UUID.test(id)) return null;
  const [post, vis] = await Promise.all([
    fetchPostById(id),
    supabase.from("posts").select("visibility, text").eq("id", id).maybeSingle(),
  ]);
  if (!post) return null;
  const row = vis.data as { visibility?: string; text?: string } | null;
  return {
    ...post,
    // The feed mapper trims; the editor starts from the stored text.
    text: typeof row?.text === "string" ? row.text.trim() : post.text,
    visibility: ((row?.visibility as Visibility) || "public") as Visibility,
  };
}

/* ── Live patch bus ─────────────────────────────────────────────────────── */

export type PostEditPatch = {
  text: string;
  media: PostMedia[];
  editedAt: string | null;
  poll?: Poll;
};

const patches = new Map<string, PostEditPatch>();
const listeners = new Set<() => void>();

export function emitPostEdited(postId: string, patch: PostEditPatch) {
  patches.set(postId, patch);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The latest saved edit for this post in this session, if any. */
export function usePostEditPatch(postId: string): PostEditPatch | undefined {
  return useSyncExternalStore(
    subscribe,
    () => patches.get(postId),
    () => patches.get(postId),
  );
}

/* ── Save ───────────────────────────────────────────────────────────────── */

export type SaveEditInput = {
  postId: string;
  text: string;
  visibility: Visibility;
  /** True when text or media changed — the only thing that counts as an edit. */
  contentChanged: boolean;
  /** Final media, in order, already uploaded (R2 URLs). Omit when unchanged. */
  media?: { kind: "image" | "video" | "doc"; url: string; label?: string | null }[];
  /** Only while the poll has no votes. */
  poll?: { question: string; options: string[] };
};

export async function savePostEdit(
  input: SaveEditInput,
): Promise<{ error?: string; editedAt?: string | null }> {
  if (!supabase) return { error: "You're offline" };
  if (!UUID.test(input.postId)) return { error: "This post can't be edited yet" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to edit this post" };

  /* posts row FIRST: the 0269 trigger snapshots post_media as it is now,
     which is the previous media. */
  const row: Record<string, unknown> = {
    text: input.text.trim() || " ",
    visibility: input.visibility,
  };
  if (input.contentChanged) row.edited_at = new Date().toISOString();
  const { data: saved, error } = await supabase
    .from("posts")
    .update(row)
    .eq("id", input.postId)
    .eq("author_id", uid)
    .select("edited_at")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!saved) return { error: "You can only edit your own posts" };

  if (input.media) {
    const del = await supabase.from("post_media").delete().eq("post_id", input.postId);
    if (del.error) return { error: del.error.message };
    if (input.media.length) {
      const ins = await supabase.from("post_media").insert(
        input.media.map((m, i) => ({
          post_id: input.postId,
          kind: m.kind,
          url: m.url,
          label: m.label ?? null,
          position: i,
        })),
      );
      if (ins.error) return { error: ins.error.message };
    }
  }

  if (input.poll) {
    const labels = input.poll.options.map((o) => o.trim()).filter(Boolean).slice(0, 6);
    const { data: opts, error: oe } = await supabase
      .from("poll_options")
      .select("vote_count")
      .eq("post_id", input.postId);
    if (oe) return { error: oe.message };
    if ((opts ?? []).some((o) => Number((o as { vote_count?: number }).vote_count ?? 0) > 0)) {
      return { error: "People have already voted, so the poll can't change" };
    }
    const q = await supabase
      .from("post_polls")
      .update({ question: input.poll.question.trim() })
      .eq("post_id", input.postId);
    if (q.error) return { error: q.error.message };
    const d = await supabase.from("poll_options").delete().eq("post_id", input.postId);
    if (d.error) return { error: d.error.message };
    const i = await supabase.from("poll_options").insert(
      labels.map((label, idx) => ({ post_id: input.postId, label, vote_count: 0, position: idx })),
    );
    if (i.error) return { error: i.error.message };
  }

  return { editedAt: (saved as { edited_at?: string | null }).edited_at ?? null };
}

/* ── History ────────────────────────────────────────────────────────────── */

export type PostVersion = {
  id: string;
  text: string;
  media: { kind: string; url: string; label?: string | null }[];
  at: string | null;
  current: boolean;
};

/**
 * Versions newest first, current on top. `available: false` when post_edits
 * is missing (0269 not applied) or unreadable — the sheet then shows only the
 * current version, with no error.
 */
export async function fetchPostHistory(
  postId: string,
  current: { text: string; media: PostMedia[]; editedAt: string | null; createdAt: string },
): Promise<{ versions: PostVersion[]; available: boolean }> {
  const top: PostVersion = {
    id: "current",
    text: current.text,
    media: current.media.map((m) => ({ kind: m.kind, url: m.url, label: m.label })),
    at: current.editedAt,
    current: true,
  };
  if (!supabase || !UUID.test(postId)) return { versions: [top], available: false };
  const { data, error } = await supabase
    .from("post_edits")
    .select("id, previous_text, previous_media, created_at")
    .eq("post_id", postId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return { versions: [top], available: false };
  const rows = (data ?? []) as Record<string, unknown>[];
  const older = rows.map((r, i) => ({
    id: String(r.id),
    text: String(r.previous_text ?? ""),
    media: (Array.isArray(r.previous_media) ? r.previous_media : [])
      .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
      .map((m) => ({ kind: String(m.kind ?? "image"), url: String(m.url ?? ""), label: (m.label as string) ?? null }))
      .filter((m) => m.url),
    at: (rows[i + 1]?.created_at as string | undefined) ?? current.createdAt ?? null,
    current: false,
  }));
  return { versions: [top, ...older], available: true };
}
