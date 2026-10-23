/**
 * Live notifications — unread count, realtime stream, and tap routing.
 *
 * Before this, notifications were a screen you had to visit: the list loaded on
 * mount only, there was no unread indicator anywhere, and nothing ever appeared
 * in the OS tray. The `notifications` table was already in the supabase_realtime
 * publication (the send-notification edge function even documents that Realtime
 * delivers the row) — the mobile client simply never subscribed.
 *
 * Owned at the app root rather than by the notifications screen so the bell badge
 * is correct wherever the user is.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import {
  countUnreadNotices,
  hydrateNoticeActor,
  markNoticeRead,
  noticeHref,
  type NoticeType,
  subscribeMyNotifications,
  type LiveNotice,
} from "@/lib/notifications";
import {
  clearNotificationBadge,
  configureNotificationHandler,
  ensureAndroidChannel,
  ensureNotificationPermission,
  presentNoticeLocally,
  registerPushToken,
} from "@/lib/push";
import { NoticeBannerHost } from "@/components/notice-banner";
import { isViewingConversation } from "@/lib/chat-ui-state";
import { haptic } from "@/lib/haptics";
import { useSession } from "@/providers/session-provider";

type Ctx = {
  /** Unread count for the bell badge. */
  unread: number;
  /** Re-read the count (after opening the screen / marking read). */
  refreshUnread: () => void;
  /** Optimistically zero the badge when the user reads everything. */
  clearUnread: () => void;
};

const Context = createContext<Ctx>({
  unread: 0,
  refreshUnread: () => {},
  clearUnread: () => {},
});

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const [unread, setUnread] = useState(0);
  /** Banners waiting / on screen, front first. */
  const [banners, setBanners] = useState<LiveNotice[]>([]);

  const dismissBanner = useCallback((id: string) => {
    setBanners((prev) => prev.filter((b) => b.id !== id));
  }, []);

  /* Opening a banner: go where the notice points (same resolver as the list and
     the tray), mark it read so the badge drops, and clear the stack — the user
     has left for the destination, so the rest wait in the inbox. */
  const openBanner = useCallback(
    (n: LiveNotice) => {
      setBanners([]);
      haptic("light");
      router.push((noticeHref(n) || "/notifications") as never);
      if (userId && !n.read) {
        setUnread((c) => Math.max(0, c - 1));
        void markNoticeRead(userId, n.id).then(refreshUnreadRef.current);
      }
    },
    [userId],
  );
  const refreshUnreadRef = useRef<() => void>(() => {});

  const refreshUnread = useCallback(() => {
    if (!userId) {
      setUnread(0);
      return;
    }
    void countUnreadNotices(userId).then(setUnread);
  }, [userId]);

  const clearUnread = useCallback(() => {
    setUnread(0);
    void clearNotificationBadge();
  }, []);

  // One-time OS setup. The handler must be installed before any notification is
  // presented, and Android silently drops notifications without a channel.
  useEffect(() => {
    configureNotificationHandler();
    void ensureAndroidChannel();
  }, []);

  // Permission + token registration, once per signed-in user. registerPushToken
  // is a deliberate no-op while remote push is unconfigured (no FCM /
  // EAS projectId) — see lib/push.ts.
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void (async () => {
      const granted = await ensureNotificationPermission();
      if (!alive || !granted) return;
      await registerPushToken(userId);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(refreshUnread, [refreshUnread]);
  refreshUnreadRef.current = refreshUnread;

  // Signing out drops anything still on screen.
  useEffect(() => {
    if (!userId) setBanners([]);
  }, [userId]);

  // Re-read on foreground: notifications may have been read on another device,
  // or arrived while the socket was asleep.
  useEffect(() => {
    let last = Date.now();
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || Date.now() - last < 30_000) return;
      last = Date.now();
      refreshUnread();
    });
    return () => sub.remove();
  }, [refreshUnread]);

  // Realtime stream → badge, haptic, in-app toast, and an OS notification.
  useEffect(() => {
    if (!userId) return;
    /** Notice ids already announced, so a redelivered row cannot toast twice. */
    const announced = new Set<string>();

    return subscribeMyNotifications(userId, (notice: LiveNotice) => {
      /**
       * Realtime can deliver the same row more than once — a resubscribe after a
       * dropped socket replays recent events — and the badge and banner should
       * not double up when it does.
       */
      if (notice.id) {
        if (announced.has(notice.id)) return;
        announced.add(notice.id);
        // Bounded: this only needs to cover a reconnect window, not a session.
        if (announced.size > 200) {
          announced.delete(announced.values().next().value as string);
        }
      }

      setUnread((n) => n + 1);

      /**
       * Don't interrupt someone who is already reading the thread.
       *
       * A message notice carries entityType 'chat' and the conversation id. If
       * that conversation is the one on screen, the message is arriving in front
       * of the reader through the realtime subscription anyway — a banner over
       * the top of it announces something they are already looking at, and it
       * covers the newest bubble while it does so.
       *
       * The badge still increments and the row is still recorded; only the
       * interruption is suppressed. Everything that is not the open thread
       * behaves exactly as before.
       */
      const inThisThread =
        notice.entityType === "chat" && isViewingConversation(notice.entityId);

      if (inThisThread) return;

      // Foreground gets the in-app banner (the OS handler suppresses its own
      // banner so the two do not both fire); background-but-alive gets the tray
      // entry. One haptic per banner, on arrival.
      void hydrateNoticeActor(notice).then((full) => {
        if (AppState.currentState === "active") {
          haptic(full.priority === "critical" || full.type === "security" ? "warning" : "success");
          setBanners((prev) =>
            prev.some((b) => b.id === full.id) ? prev : [...prev, full].slice(-8),
          );
        }
        void presentNoticeLocally(full);
      });
    });
  }, [userId]);

  // Tapping a tray notification routes to the same destination the in-app list
  // uses, so a notification means the same thing wherever it is opened.
  const handledRef = useRef<string | null>(null);
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((res) => {
      handleResponse(res);
    });
    // A tap that cold-started the app fires before this listener exists, so the
    // tray tap used to open the app on its default screen and go nowhere.
    void Notifications.getLastNotificationResponseAsync().then((res) => {
      if (res) setTimeout(() => handleResponse(res), 350);
    });
    function handleResponse(res: Notifications.NotificationResponse) {
      const data = res.notification.request.content.data as
        | {
            noticeId?: string;
            type?: string | null;
            actorId?: string | null;
            actorHandle?: string | null;
            entityType?: string | null;
            entityId?: string | null;
          }
        | undefined;
      if (!data) return;
      // The listener can fire twice for one tap (cold start + listener attach).
      if (data.noticeId && handledRef.current === data.noticeId) return;
      if (data.noticeId) handledRef.current = data.noticeId;

      const dest = noticeHref({
        id: data.noticeId ?? "",
        type: ((data.type as NoticeType | null) ?? "system"),
        text: "",
        time: "",
        createdAt: new Date().toISOString(),
        read: true,
        actorId: data.actorId ?? undefined,
        actorHandle: data.actorHandle ?? undefined,
        entityType: data.entityType ?? undefined,
        entityId: data.entityId ?? undefined,
      });
      router.push((dest || "/notifications") as never);
      if (userId && data.noticeId) {
        void markNoticeRead(userId, data.noticeId).then(refreshUnread);
      } else {
        refreshUnread();
      }
    }
    return () => sub.remove();
  }, [refreshUnread, userId]);

  const value = useMemo<Ctx>(
    () => ({ unread, refreshUnread, clearUnread }),
    [unread, refreshUnread, clearUnread],
  );

  return (
    <Context.Provider value={value}>
      {children}
      <NoticeBannerHost items={banners} onOpen={openBanner} onDismiss={dismissBanner} />
    </Context.Provider>
  );
}

export const useNotifications = () => useContext(Context);
