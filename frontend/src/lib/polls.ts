"use client";

import { supabase } from "@/lib/supabase/client";
import type { Poll } from "@/lib/store";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const b = (v: unknown, fb = false) => (typeof v === "boolean" ? v : fb);

/** Load poll meta + options + current user's votes for a set of posts. */
export async function loadPollsForPosts(
  postIds: string[],
  userId?: string | null,
): Promise<Map<string, Poll>> {
  const map = new Map<string, Poll>();
  if (!supabase || !postIds.length) return map;

  const [{ data: polls }, { data: options }] = await Promise.all([
    supabase.from("post_polls").select("post_id, question, allow_multiple").in("post_id", postIds),
    supabase
      .from("poll_options")
      .select("id, post_id, label, vote_count, position")
      .in("post_id", postIds)
      .order("position", { ascending: true }),
  ]);

  if (!polls?.length) return map;

  let myVotes: { post_id: string; option_id: string }[] = [];
  if (userId) {
    const { data } = await supabase
      .from("poll_votes")
      .select("post_id, option_id")
      .in("post_id", postIds)
      .eq("user_id", userId);
    myVotes = (data ?? []) as { post_id: string; option_id: string }[];
  }

  const optsByPost = new Map<string, { id: string; label: string; votes: number; position: number }[]>();
  for (const raw of options ?? []) {
    const r = raw as Row;
    const pid = s(r.post_id);
    const list = optsByPost.get(pid) ?? [];
    list.push({
      id: s(r.id),
      label: s(r.label),
      votes: n(r.vote_count),
      position: n(r.position),
    });
    optsByPost.set(pid, list);
  }

  const myByPost = new Map<string, Set<string>>();
  for (const v of myVotes) {
    const set = myByPost.get(v.post_id) ?? new Set();
    set.add(v.option_id);
    myByPost.set(v.post_id, set);
  }

  for (const raw of polls) {
    const r = raw as Row;
    const pid = s(r.post_id);
    const opts = (optsByPost.get(pid) ?? []).sort((a, b) => a.position - b.position);
    if (!opts.length) continue;
    const mine = myByPost.get(pid) ?? new Set();
    const myVotesIdx = opts
      .map((o, i) => (mine.has(o.id) ? i : -1))
      .filter((i) => i >= 0);
    map.set(pid, {
      question: s(r.question),
      allowMultiple: b(r.allow_multiple),
      options: opts.map((o) => ({ id: o.id, label: o.label, votes: o.votes })),
      myVotes: myVotesIdx,
    });
  }

  return map;
}

/**
 * Persist a vote action.
 * - single: replace previous selection with `optionId` (or clear if same + unvote)
 * - multi: toggle `optionId` on/off
 */
export async function persistPollVote(input: {
  postId: string;
  optionId: string;
  allowMultiple: boolean;
  /** True when user is selecting this option; false when removing (multi uncheck). */
  select: boolean;
  /** Current option ids already selected (for single replace). */
  previousOptionIds: string[];
}): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Service unavailable" };
  const { data: auth } = await sb.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to vote" };

  const { postId, optionId, allowMultiple, select, previousOptionIds } = input;

  try {
    if (allowMultiple) {
      if (select) {
        const { error } = await sb.from("poll_votes").upsert(
          { post_id: postId, user_id: uid, option_id: optionId },
          { onConflict: "post_id,user_id,option_id" },
        );
        if (error) return { error: error.message };
      } else {
        const { error } = await sb
          .from("poll_votes")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", uid)
          .eq("option_id", optionId);
        if (error) return { error: error.message };
      }
      return {};
    }

    // Single choice: remove previous rows, then insert new (or clear if re-tapping same)
    const sameOnly =
      previousOptionIds.length === 1 && previousOptionIds[0] === optionId && !select;

    if (previousOptionIds.length) {
      const { error: delErr } = await sb
        .from("poll_votes")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", uid);
      if (delErr) return { error: delErr.message };
    }

    if (!sameOnly && select) {
      const { error } = await sb.from("poll_votes").insert({
        post_id: postId,
        user_id: uid,
        option_id: optionId,
      });
      if (error) return { error: error.message };
    }
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Vote failed" };
  }
}

export async function savePostPoll(input: {
  postId: string;
  question: string;
  options: string[];
  allowMultiple: boolean;
}): Promise<{ error?: string; optionIds?: string[] }> {
  const sb = supabase;
  if (!sb) return { error: "Service unavailable" };

  const { error: pe } = await sb.from("post_polls").insert({
    post_id: input.postId,
    question: input.question,
    allow_multiple: input.allowMultiple,
  });
  if (pe) return { error: pe.message };

  const rows = input.options.map((label, i) => ({
    post_id: input.postId,
    label,
    vote_count: 0,
    position: i,
  }));
  const { data, error: oe } = await sb.from("poll_options").insert(rows).select("id, position");
  if (oe) return { error: oe.message };

  const sorted = [...(data ?? [])].sort(
    (a, b) => n((a as Row).position) - n((b as Row).position),
  );
  return { optionIds: sorted.map((r) => s((r as Row).id)) };
}

/**
 * Edit a poll that nobody has voted on yet (question + options).
 *
 * Refuses once any option has a vote: changing the options under existing votes
 * would silently change what people voted for (X does not allow it either). The
 * composer already shows a voted poll as read-only; this is the second check.
 */
export async function updatePostPoll(input: {
  postId: string;
  question: string;
  options: string[];
}): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Service unavailable" };
  const labels = input.options.map((o) => o.trim()).filter(Boolean).slice(0, 6);
  if (labels.length < 2) return { error: "A poll needs at least two options" };

  const { data: current, error: ce } = await sb
    .from("poll_options")
    .select("vote_count")
    .eq("post_id", input.postId);
  if (ce) return { error: ce.message };
  if ((current ?? []).some((r) => n((r as Row).vote_count) > 0)) {
    return { error: "People have already voted, so the poll can't change" };
  }

  const { error: qe } = await sb
    .from("post_polls")
    .update({ question: input.question.trim() })
    .eq("post_id", input.postId);
  if (qe) return { error: qe.message };

  const { error: de } = await sb.from("poll_options").delete().eq("post_id", input.postId);
  if (de) return { error: de.message };
  const { error: ie } = await sb.from("poll_options").insert(
    labels.map((label, i) => ({ post_id: input.postId, label, vote_count: 0, position: i })),
  );
  if (ie) return { error: ie.message };
  return {};
}
