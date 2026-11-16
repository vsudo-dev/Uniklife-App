import type { Metadata } from "next";
import { CreateBusinessWizard } from "@/components/business-profiles/create-business-wizard";

export const metadata: Metadata = {
  title: "Create business",
};

export default function NewBusinessPage() {
  return <CreateBusinessWizard />;
}
