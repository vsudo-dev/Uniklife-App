import type { Metadata } from "next";
import { LegalArticle } from "@/components/legal/legal-article";
import { LEGAL_DOCS } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: LEGAL_DOCS.privacy.summary,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return <LegalArticle doc={LEGAL_DOCS.privacy} />;
}
