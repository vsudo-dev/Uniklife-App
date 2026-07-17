import type { Metadata } from "next";
import { ProfilePageClient } from "@/components/profile/profile-page-client";

/** Dynamic profiles (uuid / handle / name slug) — not limited to mock people. */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const label = decodeURIComponent(username || "Profile");
  return {
    title: label.length > 48 ? "Profile" : label,
    description: "Member profile on Unikbiz",
  };
}

export default async function ProfileEntityPage({ params }: Props) {
  const { username } = await params;
  return <ProfilePageClient username={username} />;
}
