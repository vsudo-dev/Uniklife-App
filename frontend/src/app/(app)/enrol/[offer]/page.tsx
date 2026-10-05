import { Suspense } from "react";
import type { Metadata } from "next";
import { EnrolCheckout } from "@/components/growth/enrol-checkout";

export const metadata: Metadata = {
  title: "Enrol",
  description: "Enrol in a Uniklife level or course and pay securely online.",
  robots: { index: false },
};

export default async function EnrolPage({ params }: { params: Promise<{ offer: string }> }) {
  const { offer } = await params;
  return (
    <Suspense>
      <EnrolCheckout offer={decodeURIComponent(offer)} />
    </Suspense>
  );
}
