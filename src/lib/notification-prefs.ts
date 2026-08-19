"use client";

/* ---------------------------------------------------------------------------
   Notification preferences.

   `notification_prefs` has existed since migration 0001 and send-notification
   has always read it, but nothing ever wrote it — there was no UI in web or
   mobile, so the row sat at its defaults for every member on the platform.
   That became a real problem once the email studio started sending: every
   template footer offers "Unsubscribe", and comm-gateway now suppresses
   non-transactional mail for anyone opted out, so members need a way to say so.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type NotificationPrefs = {
  push: boolean;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  quiet_start: string | null;
  quiet_end: string | null;
};

export const DEFAULT_PREFS: NotificationPrefs = {
  push: true,
  email: true,
  sms: false,
  whatsapp: false,
  quiet_start: null,
  quiet_end: null,
};

export type PrefChannel = "push" | "email" | "sms" | "whatsapp";

export const CHANNEL_COPY: Record<PrefChannel, { label: string; desc: string }> = {
  push: {
    label: "Push notifications",
    desc: "Alerts on your phone for messages, enquiries and quotes.",
  },
  email: {
    label: "Email",
    desc: "Updates, digests and announcements sent to your inbox.",
  },
  sms: {
    label: "SMS",
    desc: "Text messages for time-critical updates. Carrier charges may apply.",
  },
  whatsapp: {
    label: "WhatsApp",
    desc: "Updates on the WhatsApp number linked to your account.",
  },
};

export async function loadNotificationPrefs(): Promise<{
  data: NotificationPrefs;
  error?: string;
}> {
  if (!supabase) return { data: DEFAULT_PREFS, error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { data: DEFAULT_PREFS, error: "Sign in to manage notifications" };

  const { data, error } = await supabase
    .from("notification_prefs")
    .select("push, email, sms, whatsapp, quiet_start, quiet_end")
    .eq("user_id", uid)
    .maybeSingle();

  if (error) return { data: DEFAULT_PREFS, error: error.message };
  // An absent row means defaults, matching how the senders read it.
  if (!data) return { data: DEFAULT_PREFS };

  const row = data as Record<string, unknown>;
  const b = (v: unknown, fb: boolean) => (typeof v === "boolean" ? v : fb);
  return {
    data: {
      push: b(row.push, true),
      email: b(row.email, true),
      sms: b(row.sms, false),
      whatsapp: b(row.whatsapp, false),
      quiet_start: typeof row.quiet_start === "string" ? row.quiet_start : null,
      quiet_end: typeof row.quiet_end === "string" ? row.quiet_end : null,
    },
  };
}

/** Upsert, because the row may not exist: the signup trigger creates one, but
    accounts made before it — and the bulk import — have none. */
export async function saveNotificationPrefs(
  patch: Partial<NotificationPrefs>,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to manage notifications" };

  const { error } = await supabase
    .from("notification_prefs")
    .upsert({ user_id: uid, ...patch }, { onConflict: "user_id" });
  if (error) return { error: error.message };
  return {};
}
