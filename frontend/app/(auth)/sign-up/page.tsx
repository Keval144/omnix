import type { Metadata } from "next";
import { SignupForm } from "@/features/auth/components/signup-form";

export const metadata: Metadata = {
  title: "Sign Up",
  description:
    "Create your Omnix account and start generating AI-powered notebooks",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <SignupForm />;
}
