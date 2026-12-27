import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { SmoothScroll } from "@/components/providers/smooth-scroll";
import {
  CTASection,
  FeaturesSection,
  FreePricing,
  Hero,
  StatsSection,
} from "@/features/landing";
import { getSession } from "@/lib/get-session";

export const metadata: Metadata = {
  title: "Omnix - AI Data Science & ML Notebook Platform",
  description:
    "Upload CSV or Excel datasets, chat with an AI data science assistant, and generate structured Jupyter (.ipynb) notebooks in minutes.",
};

async function RedirectIfAuthenticated() {
  const session = await getSession();
  if (session?.session) {
    redirect("/dashboard");
  }
  return null;
}

export default function Home() {
  return (
    <SmoothScroll>
      <Suspense fallback={null}>
        <RedirectIfAuthenticated />
      </Suspense>
      <Header />
      <main id="main-content">
        <Hero />
        <StatsSection />
        <FeaturesSection />
        <FreePricing />
        <CTASection />
      </main>
      <Footer />
    </SmoothScroll>
  );
}
