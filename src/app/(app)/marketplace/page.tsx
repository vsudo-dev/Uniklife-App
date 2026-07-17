import type { Metadata } from "next";
import { MarketplaceScreen } from "@/components/market/marketplace-screen";

export const metadata: Metadata = { title: "Marketplace" };

export default function MarketplacePage() {
  return <MarketplaceScreen />;
}
