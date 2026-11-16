"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Pin, Trash2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import {
  addNote,
  deleteNote,
  listNotes,
  updateNote,
  type AdminNote,
  type NoteSubject,
} from "@/lib/admin-notes";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Panel } from "./widgets";

const when = (v?: string | null) =>
  v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";

/* Private staff notes for a member or business. Saved on the server, so they
   survive a refresh and are shared between staff; every add, edit, pin and
   delete is also written to the activity log (the previous text is kept there
   when a note is edited or deleted). */
export function AdminNotesPanel({
  subjectType,
  subjectId,
  onChanged,
}: {
  subjectType: NoteSubject;
  subjectId?: string;
  /** Called after any change so the Activity tab can refresh. */
  onChanged?: () => void;
}) {
  const [notes, setNotes] = useState<AdminNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  const load = useCallback(async () => {
    if (!subjectId) {
      setLoading(false);
      setError("This record has no linked id yet.");
      return;
    }
    const res = await listNotes(subjectType, subjectId);
    if (res.error) setError(res.error);
    else {
      setError(null);
      setNotes(res.notes ?? []);
    }
    setLoading(false);
  }, [subjectType, subjectId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  async function run(fn: () => Promise<{ error?: string }>, okMsg: string) {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.error) {
      toast(res.error, "danger");
      return false;
    }
    toast(okMsg, "success");
    await load();
    onChanged?.();
    return true;
  }

  async function add() {
    if (!subjectId || !draft.trim()) return;
    if (await run(() => addNote(subjectType, subjectId, draft.trim()), "Note saved")) setDraft("");
  }

  async function saveEdit(n: AdminNote) {
    if (!editText.trim() || editText.trim() === n.body) {
      setEditingId(null);
      return;
    }
    if (await run(() => updateNote(n.id, { text: editText.trim() }), "Note updated")) setEditingId(null);
  }

  async function remove(n: AdminNote) {
    const ok = await confirmDialog({
      title: "Delete this note?",
      description: "The note is removed. The text stays in the activity log.",
      detail: n.body.length > 120 ? `${n.body.slice(0, 120)}…` : n.body,
      tone: "danger",
      confirmLabel: "Delete note",
    });
    if (ok) await run(() => deleteNote(n.id), "Note deleted");
  }

  return (
    <div className="space-y-3">
      <Panel title="Internal notes" sub="Private to staff — never visible to the member. Saved, and logged in Activity.">
        <div className="space-y-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void add();
            }}
            rows={3}
            maxLength={4000}
            placeholder="Add a private note…  (Ctrl+Enter to save)"
            className="input w-full py-2"
          />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-ink-3">{draft.length}/4000</span>
            <button
              type="button"
              onClick={() => void add()}
              disabled={busy || !draft.trim() || !subjectId}
              className={btn("primary", "sm", "disabled:opacity-40")}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Save note
            </button>
          </div>
        </div>
      </Panel>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-ink-3">
          <Loader2 className="size-4 animate-spin" /> Loading notes…
        </div>
      ) : error ? (
        <div className="card border border-warning/30 bg-warning/5 p-4 text-[13px]">
          <p className="font-bold text-warning">Could not load notes</p>
          <p className="mt-1 text-ink-2">{error}</p>
        </div>
      ) : notes.length === 0 ? (
        <p className="py-4 text-center text-[13px] text-ink-3">No notes yet.</p>
      ) : (
        <div className="space-y-2">
          {notes.map((n) => (
            <div key={n.id} className={cn("card p-3.5", n.pinned && "border-gold/30 bg-gold/5")}>
              {editingId === n.id ? (
                <div className="space-y-2">
                  <textarea
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    rows={3}
                    maxLength={4000}
                    className="input w-full py-2"
                    autoFocus
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" className={btn("soft", "sm")} onClick={() => setEditingId(null)} disabled={busy}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={btn("primary", "sm", "disabled:opacity-40")}
                      onClick={() => void saveEdit(n)}
                      disabled={busy || !editText.trim()}
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-2.5">
                    {n.pinned && <Pin className="mt-0.5 size-3.5 shrink-0 text-gold" />}
                    <p className="flex-1 whitespace-pre-wrap break-words text-[13px] text-ink-2">{n.body}</p>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        title={n.pinned ? "Unpin" : "Pin to top"}
                        disabled={busy}
                        onClick={() => void run(() => updateNote(n.id, { pinned: !n.pinned }), n.pinned ? "Unpinned" : "Pinned")}
                        className="rounded p-1.5 text-ink-3 hover:bg-card-2 hover:text-ink"
                      >
                        <Pin className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Edit"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(n.id);
                          setEditText(n.body);
                        }}
                        className="rounded p-1.5 text-ink-3 hover:bg-card-2 hover:text-ink"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        disabled={busy}
                        onClick={() => void remove(n)}
                        className="rounded p-1.5 text-ink-3 hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-3">
                    {n.created_by_name || "Staff"} · {when(n.created_at)}
                    {n.edited ? ` · edited${n.updated_by_name ? ` by ${n.updated_by_name}` : ""} ${when(n.updated_at)}` : ""}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
