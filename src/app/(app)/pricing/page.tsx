import type { Metadata } from "next";
import { PricingScreen } from "@/components/billing/pricing-screen";

export const metadata: Metadata = {
  title: "Plans & pricing",
  description: "Plans that grow your business — pay to grow faster, never to use Uniklife.",
};

export default function PricingPage() {
  return <PricingScreen />;
}
