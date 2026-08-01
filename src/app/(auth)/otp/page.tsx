import type { Metadata } from "next";
import { OtpCard } from "@/components/auth/otp-card";

export const metadata: Metadata = { title: "Login with OTP" };

export default function OtpPage() {
  return <OtpCard />;
}
