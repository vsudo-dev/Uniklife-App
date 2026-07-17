import type { Metadata } from "next";
import { InviteLanding } from "@/components/growth/invite-landing";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `You're invited · ${decodeURIComponent(code || "Unikbiz")}`,
    description: "Join Unikbiz with a personal invite — welcome gifts and India's business network.",
    robots: { index: false, follow: true },
  };
}

export default async function InviteCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <InviteLanding code={decodeURIComponent(code || "")} />;
}
