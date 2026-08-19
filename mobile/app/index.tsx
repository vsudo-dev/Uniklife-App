import { useCallback, useState } from "react";
import { Redirect } from "expo-router";
import { LaunchSplash } from "@/components/launch-splash";
import { useSession } from "@/providers/session-provider";

/** Native boot sequence: never expose a blank frame while auth restores. */
export default function Index() {
  const { session, loading, me } = useSession();
  const [splashComplete, setSplashComplete] = useState(false);
  const completeSplash = useCallback(() => setSplashComplete(true), []);

  if (!splashComplete || loading) {
    return (
      <LaunchSplash
        ready={!loading}
        userName={me?.name}
        onComplete={completeSplash}
      />
    );
  }
  return <Redirect href={session ? "/(tabs)/home" : "/(auth)/login"} />;
}
