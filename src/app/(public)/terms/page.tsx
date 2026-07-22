import type { Metadata } from "next";
import { LegalArticle } from "@/components/legal/legal-article";
import { LEGAL_DOCS } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description: LEGAL_DOCS.terms.summary,
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return <LegalArticle doc={LEGAL_DOCS.terms} />;
}
