import type { Metadata } from "next";
import { LegalArticle } from "@/components/legal/legal-article";
import { LEGAL_DOCS } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "FAQ",
  description: LEGAL_DOCS.faq.summary,
  alternates: { canonical: "/faq" },
};

export default function FaqPage() {
  return <LegalArticle doc={LEGAL_DOCS.faq} />;
}
