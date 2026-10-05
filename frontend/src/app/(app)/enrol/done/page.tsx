import { Suspense } from "react";
import type { Metadata } from "next";
import { EnrolDone } from "@/components/growth/enrol-checkout";

export const metadata: Metadata = {
  title: "Enrolment",
  description: "Confirming your enrolment.",
  robots: { index: false },
};

export default function EnrolDonePage() {
  return (
    <Suspense>
      <EnrolDone />
    </Suspense>
  );
}
