/**
 * Where web checkout sends the browser back: `uniklife://enrol-return?request=<id>`
 * (or `?kind=event&event=<slug>` for paid tickets). Reached either by
 * openAuthSessionAsync closing the browser, or by a plain deep-link open from
 * the web thank-you page's "Back to App" button.
 *
 * Asks enrol-verify (server-side gateway lookup) for the order's status and
 * polls for up to 60s if the payment has not been confirmed yet, then
 * refreshes level / enrolments so Membership and the LMS show it at once.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { BigButton, Card, Pill } from "@/components/affiliate/kit";
import { latestAwaitingRequestId, pollEnrolment, type EnrolVerify } from "@/lib/enrol";
import { createThemedStyles } from "@/lib/themed-styles";
import { markEnrolReturnScreen, useEnrolRefresh } from "@/lib/use-enrol";
import { invalidate } from "@/lib/query-cache";
import { useTheme } from "@/providers/theme-provider";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Animated, { ZoomIn, useReducedMotion } from "react-native-reanimated";
import { useVivid } from "@/components/ui/premium";
import { haptic } from "@/lib/haptics";

type Phase = "checking" | "confirmed" | "pending" | "failed" | "none";

export default function EnrolReturnScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { request, kind, event } = useLocalSearchParams<{ request?: string; kind?: string; event?: string }>();
  const isEvent = kind === "event" || !!event;
  const refreshAll = useEnrolRefresh();
  const [phase, setPhase] = useState<Phase>("checking");
  const [result, setResult] = useState<EnrolVerify | null>(null);
  const [attempt, setAttempt] = useState(0);

  markEnrolReturnScreen();
  const reduce = useReducedMotion();
  const mint = useVivid("mint");
  useEffect(() => {
    if (phase === "confirmed") haptic("success");
    else if (phase === "failed") haptic("error");
  }, [phase]);

  useEffect(() => {
    let alive = true;
    setPhase("checking");
    void (async () => {
      if (isEvent) invalidate("event");
      const id =
        (typeof request === "string" && request) || (isEvent ? null : await latestAwaitingRequestId());
      if (!alive) return;
      if (!id && isEvent && typeof event === "string" && event) {
        // No order id on the link: the event screen re-reads its tickets itself.
        router.replace(`/event/${event}` as never);
        return;
      }
      if (!id) {
        await refreshAll();
        if (alive) setPhase("none");
        return;
      }
      const r = await pollEnrolment(id, { timeoutMs: 60_000, isAlive: () => alive });
      if (!alive) return;
      setResult(r);
      await refreshAll();
      if (isEvent || r?.kind === "event") invalidate("event");
      if (!alive) return;
      if (r?.status === "confirmed") setPhase("confirmed");
      else if (r?.status === "failed" || r?.status === "cancelled") setPhase("failed");
      else setPhase("pending");
    })();
    return () => {
      alive = false;
    };
  }, [request, event, isEvent, attempt, refreshAll]);
  const ticket = isEvent || result?.kind === "event";

  const goOn = () => {
    if (ticket && typeof event === "string" && event) router.replace(`/event/${event}` as never);
    else if (result?.kind === "course" && result.course_slug) router.replace(`/course/${result.course_slug}` as never);
    else router.replace("/membership" as never);
  };

  const what =
    ticket
      ? "your ticket"
      : result?.kind === "course"
      ? "the course"
      : result?.level
        ? `${result.level.toUpperCase()} membership`
        : "your enrolment";

  return (
    <View style={s.page}>
      <View style={{ paddingTop: glassHeaderHeight(insets.top) + 16, paddingHorizontal: 16 }}>
        <Card style={{ gap: 12, alignItems: "flex-start" }}>
          {phase === "checking" ? (
            <>
              <ActivityIndicator color={colors.blue} />
              <Text style={s.title}>{ticket ? "Checking your ticket…" : "Checking your enrolment…"}</Text>
              <Text style={s.body}>This can take up to a minute while the payment is confirmed.</Text>
            </>
          ) : phase === "confirmed" ? (
            <>
              <Animated.View entering={reduce ? undefined : ZoomIn.springify().damping(12)}>
                <LinearGradient colors={mint} style={{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name="checkmark" size={34} color="#FFFFFF" />
                </LinearGradient>
              </Animated.View>
              <Pill label={ticket ? "Ticket confirmed" : "Enrolment confirmed"} tone={colors.events} icon="checkmark-circle-outline" />
              <Text style={s.title}>You&apos;re in</Text>
              <Text style={s.body}>Your access to {what} is ready.</Text>
              <BigButton label={ticket ? "See my ticket" : result?.kind === "course" ? "Open the course" : "See my membership"} onPress={goOn} />
            </>
          ) : phase === "pending" ? (
            <>
              <Pill label={ticket ? "Ticket pending" : "Enrolment pending"} tone={colors.orange} icon="time-outline" />
              <Text style={s.title}>Waiting for the payment confirmation</Text>
              <Text style={s.body}>
                If you completed the payment, access turns on automatically as soon as it is confirmed.
                You can leave this screen.
              </Text>
              <BigButton label="Check again" onPress={() => setAttempt((n) => n + 1)} />
              <BigButton label={ticket ? "Back to the event" : "Back to membership"} tone={colors.muted} onPress={goOn} />
            </>
          ) : phase === "failed" ? (
            <>
              <Pill label="Payment not completed" tone={colors.danger} icon="close-circle-outline" />
              <Text style={s.body}>The payment did not go through, so the enrolment was not completed. You can try again.</Text>
              <BigButton label="Back" onPress={goOn} />
            </>
          ) : (
            <>
              <Text style={s.title}>No open enrolment found</Text>
              <BigButton label="See my membership" onPress={() => router.replace("/membership" as never)} />
            </>
          )}
        </Card>
      </View>
      <GlassHeader title="Enrolment" />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  title: { fontSize: 17, fontWeight: "800" as const, color: c.text },
  body: { fontSize: 13, lineHeight: 19, color: c.muted },
}));
