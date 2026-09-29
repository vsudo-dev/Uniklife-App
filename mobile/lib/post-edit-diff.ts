/**
 * What an edit changed — pure, so the composer, the store and the tests agree.
 *
 * The composer uses it to keep Save disabled until something actually changed
 * and to decide whether closing needs a "Discard changes?" prompt. The store
 * uses the same answer to decide whether the save is an EDIT (text or media
 * changed → stamp edited_at, which writes a history row server-side) or only a
 * setting change (audience) that must not show the "Edited" label.
 *
 * Mirror of frontend/src/lib/post-edit-diff.ts — keep the two identical.
 */

export type EditSnapshot = {
  text: string;
  visibility: string;
  /** Media in display order, by URL. A pending upload uses a local key instead. */
  media: string[];
  /** Present only while the poll is still editable (no votes yet). */
  poll?: { question: string; options: string[] } | null;
};

export type EditChanges = {
  text: boolean;
  visibility: boolean;
  media: boolean;
  poll: boolean;
  /** Text or media — what the "Edited" label and the history are about. */
  content: boolean;
  any: boolean;
};

/** Trailing whitespace and CRLF differences are not an edit. */
export function normalizeEditText(s: string | null | undefined): string {
  return (s ?? "").replace(/\r\n/g, "\n").replace(/\s+$/u, "");
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function cleanOptions(opts: string[]): string[] {
  return opts.map((o) => o.trim()).filter(Boolean);
}

export function diffEdit(original: EditSnapshot, draft: EditSnapshot): EditChanges {
  const text = normalizeEditText(original.text) !== normalizeEditText(draft.text);
  const visibility = original.visibility !== draft.visibility;
  const media = !sameList(original.media, draft.media);
  const poll =
    !!original.poll &&
    !!draft.poll &&
    (original.poll.question.trim() !== draft.poll.question.trim() ||
      !sameList(cleanOptions(original.poll.options), cleanOptions(draft.poll.options)));
  const content = text || media;
  return { text, visibility, media, poll, content, any: content || visibility || poll };
}

export function hasEditChanges(original: EditSnapshot, draft: EditSnapshot): boolean {
  return diffEdit(original, draft).any;
}
