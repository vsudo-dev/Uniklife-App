/**
 * Who the signed-in person is, according to this platform.
 *
 * Eight screens each derived the display name themselves, all the same way:
 *
 *     session.user.user_metadata.name || email.split("@")[0] || "You"
 *
 * user_metadata comes from the identity provider. Signing in with Google fills it with
 * whatever that Google account is called, so the composer greeted people by their Gmail
 * display name while the account menu — which reads the profiles table — showed the name
 * they actually set up here. Same person, two names, depending on the screen.
 *
 * The profile is the identity: it is what a post is published under, what other members
 * see, and what the person chose. Auth metadata is only a seed for the very first render
 * after sign-up, before the profile row has been read.
 *
 * One hook so a ninth screen cannot get it wrong by copying the old line.
 */
import { useMemo } from "react";
import { useCached } from "@/lib/use-cached";
import { key } from "@/lib/query-cache";
import { fetchMyProfile } from "@/lib/profiles";
import { useSession } from "@/providers/session-provider";

export type Me = {
  id: string | null;
  /** Platform display name. Falls back to the provider only until the profile loads. */
  name: string;
  avatarUrl?: string;
  handle?: string;
  email: string;
};

export function useMe(): Me {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  // Cached and persisted: the identity is read on nearly every screen, and refetching
  // it per screen would be a round trip each time for something that rarely changes.
  //
  // KEY NAMING — do not move this back to "my-profile".
  //
  // This hook stores a bare PublicProfile. The Profile tab stores a whole bundle
  // ({ profile, businesses, posts, products, connections }) and used to store it
  // under the SAME "my-profile:<uid>" key. Two shapes, one key, both persisted:
  // whichever fetched last won, and the loser read a shape it did not understand.
  //
  // That is why signing out and back in showed a blank profile. The wipe on
  // sign-out is correct, but the re-login mounts the home screen first, so this
  // hook refilled the key with a bare profile; opening the Profile tab then read
  // it, found it younger than its 45s TTL, skipped the fetch entirely, and got
  // `undefined` for `bundle.profile` — no handle, no avatar, every count zero.
  const { data: profile } = useCached(
    userId ? key("me-card", userId) : null,
    () => fetchMyProfile(userId as string),
    { ttl: 300_000, persist: true },
  );

  return useMemo(() => {
    const fromProvider =
      (session?.user?.user_metadata?.name as string | undefined) ||
      session?.user?.email?.split("@")[0] ||
      "You";
    return {
      id: userId,
      // The profile wins the moment it is available.
      name: profile?.name?.trim() || fromProvider,
      avatarUrl: profile?.avatarUrl || undefined,
      handle: profile?.handle || undefined,
      email: session?.user?.email ?? "",
    };
  }, [profile, session, userId]);
}
