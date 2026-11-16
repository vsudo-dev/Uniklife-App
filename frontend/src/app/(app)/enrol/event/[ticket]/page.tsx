import { Suspense } from "react";
import type { Metadata } from "next";
import { EnrolCheckout } from "@/components/growth/enrol-checkout";

export const metadata: Metadata = {
  title: "Register",
  description: "Register for a Uniklife event and pay securely online.",
  robots: { index: false },
};

export default async function EnrolEventPage({ params }: { params: Promise<{ ticket: string }> }) {
  const { ticket } = await params;
  return (
    <Suspense>
      <EnrolCheckout eventTicket={decodeURIComponent(ticket)} />
    </Suspense>
  );
}
