import type { Metadata } from "next";
import { ForgotCard } from "@/components/auth/forgot-card";

export const metadata: Metadata = { title: "Reset password · Unikbiz" };

export default function ForgotPage() {
  return <ForgotCard />;
}
