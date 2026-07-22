import type { Metadata } from "next";
import { LegalArticle } from "@/components/legal/legal-article";
import { LEGAL_DOCS } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy",
  description: LEGAL_DOCS.refund.summary,
  alternates: { canonical: "/refund" },
};

export default function RefundPage() {
  return <LegalArticle doc={LEGAL_DOCS.refund} />;
}
