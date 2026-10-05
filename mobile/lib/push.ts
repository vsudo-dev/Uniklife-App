/**
 * Notification presentation + push-token groundwork.
 *
 * expo-notifications was a dependency and an app.json plugin but was imported
 * NOWHERE, so the app never asked for notification permission, never created an
 * Android channel, and never presented a system notification.
 *
 * WHAT WORKS HERE, AND WHAT CANNOT
 *
 * Local notifications work with no push infrastructure at all — that is what
 * `presentNoticeLocally` uses, driven by the realtime `notifications` stream. So
 * a notification arriving while the app is running now surfaces as a real system
 * notification.
 *
 * REMOTE push cannot work on this build yet, and no client code can change that:
 * there is no google-services.json, no android.googleServicesFile in app.json, no
 * google-services Gradle plugin, and no EAS projectId. Android delivers remote
 * push only through FCM — including Expo's push service, which relays via FCM —
 * so a token cannot be issued or delivered to. `registerPushToken` is therefore
 * written to be a clean no-op until those credentials exist, rather than throwing
 * (getExpoPushTokenAsync throws without a projectId). Once FCM is configured it
 * starts working with no further code change.
 */
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "@/lib/supabase";
import type { LiveNotice } from "@/lib/notifications";

const ANDROID_CHANNEL_ID = "default";

/**
 * How a notification behaves when one arrives while the app is foregrounded.
 *
 * Banner is suppressed in the foreground: the user is already looking at the
 * app, where the badge and the in-app toast handle it. Listing and the count
 * still update so the tray stays truthful.
 */
export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: false,
      shouldPlaySound: false,
      shouldSetBadge: true,
      shouldShowBanner: false,
      shouldShowList: true,
    }),
  });
}

/** Android needs an explicit channel or notifications are silently dropped. */
export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: "General",
      importance: Notifications.AndroidImportance.DEFAULT,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      sound: "default",
    });
  } catch {
    /* channel already exists, or notifications unavailable — non-fatal */
  }
}

/** Ask once. Returns true when we may present notifications. */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    // Do not re-prompt when the user has explicitly denied.
    if (current.status === "denied" && !current.canAskAgain) return false;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

/** The EAS project id getExpoPushTokenAsync requires. Absent on this build. */
function easProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: string } }
    | undefined;
  const id = extra?.eas?.projectId;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/**
 * Register this device's push token against `devices` (RLS: p_device allows a
 * user to write their own row).
 *
 * No-ops without an EAS projectId — see the file header. Returns the token when
 * one was stored, so a caller can tell whether push is actually live.
 */
export async function registerPushToken(userId: string): Promise<string | null> {
  if (!supabase || !userId) return null;
  const projectId = easProjectId();
  if (!projectId) {
    // Remote push is not configured for this build. Silent by design: this runs
    // on every sign-in and is not something the user can act on.
    return null;
  }
  try {
    if (!(await ensureNotificationPermission())) return null;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token) return null;
    // One row per (user, token): re-registering the same device must not pile up.
    await supabase
      .from("devices")
      .upsert(
        { user_id: userId, push_token: token, platform: Platform.OS },
        { onConflict: "user_id,push_token" },
      );
    return token;
  } catch {
    return null;
  }
}

/**
 * Surface a realtime notice as a system notification.
 *
 * This is a LOCAL notification, so it needs none of the FCM setup remote push
 * would. It is what makes the feature work today.
 */
export async function presentNoticeLocally(notice: LiveNotice): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: notice.actor ? notice.actor : "Uniklife",
        body: notice.text,
        // Carried through to the tap handler so it can route to the right screen.
        data: {
          noticeId: notice.id,
          // type + actor travel too: without them the tap handler rebuilt the
          // notice as type "system", so anything not resolved by entity alone
          // (connection, follow without handle, ai) landed on Home.
          type: notice.type,
          actorId: notice.actorId ?? null,
          actorHandle: notice.actorHandle ?? null,
          entityType: notice.entityType ?? null,
          entityId: notice.entityId ?? null,
        },
      },
      // null trigger = present immediately.
      trigger: null,
    });
  } catch {
    /* permission revoked mid-session, or unavailable — never break the stream */
  }
}

/** Clear the OS badge (called when the notifications screen is opened). */
export async function clearNotificationBadge(): Promise<void> {
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch {
    /* unsupported — ignore */
  }
}
