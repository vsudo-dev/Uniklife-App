"use client";

/* Private staff notes on a member or a business. Saved server-side (admin_notes,
   service-role only) and audit-logged on every add / edit / pin / delete, so the
   note and the trail of changes to it both survive a refresh. */

import { invokeAdminOps } from "@/lib/admin-ops";

export type NoteSubject = "user" | "business";

export type AdminNote = {
  id: string;
  body: string;
  pinned: boolean;
  edited: boolean;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_by: string | null;
  updated_by_name: string | null;
  updated_at: string | null;
};

export async function listNotes(
  subjectType: NoteSubject,
  subjectId: string,
): Promise<{ notes?: AdminNote[]; error?: string }> {
  const { data, error } = await invokeAdminOps<{ notes?: AdminNote[] }>({
    action: "notes_list",
    subject_type: subjectType,
    subject_id: subjectId,
  });
  if (error) return { error };
  return { notes: data?.notes ?? [] };
}

export async function addNote(
  subjectType: NoteSubject,
  subjectId: string,
  text: string,
  pinned = false,
): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({
    action: "note_add",
    subject_type: subjectType,
    subject_id: subjectId,
    text,
    pinned,
  });
  return { error };
}

export async function updateNote(
  noteId: string,
  patch: { text?: string; pinned?: boolean },
): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({ action: "note_update", note_id: noteId, ...patch });
  return { error };
}

export async function deleteNote(noteId: string): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({ action: "note_delete", note_id: noteId });
  return { error };
}
