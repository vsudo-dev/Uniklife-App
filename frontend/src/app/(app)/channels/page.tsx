import type { Metadata } from "next";
import { ChannelsScreen } from "@/components/channels/channels-screen";

export const metadata: Metadata = {
  title: "Channels",
  description:
    "Every group and channel you are part of, and the ones open to your member level — announcements, discussion and photos in one place.",
};

export default function ChannelsPage() {
  return <ChannelsScreen />;
}
