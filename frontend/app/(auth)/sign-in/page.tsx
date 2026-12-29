import type { Metadata } from "next";
import { SigninForm } from "@/features/auth/components/signin-form";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your Omnix account to access AI-powered notebooks",
  robots: { index: false, follow: false },
};

export default function SignInPage() {
  return <SigninForm />;
}
