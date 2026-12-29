import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import {
  CTASection,
  FeaturesSection,
  FreePricing,
  Hero,
  StatsSection,
  WorkflowSection,
} from "@/features/landing";
import { getSession } from "@/lib/get-session";

export const metadata: Metadata = {
  title: "Omnix - AI Data Science & ML Notebook Platform",
  description:
    "Upload CSV or Excel datasets, chat with an AI data science assistant grounded in 18 curated ML guides, and generate structured Jupyter (.ipynb) notebooks in minutes.",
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
    <>
      <Suspense fallback={null}>
        <RedirectIfAuthenticated />
      </Suspense>
      <div className="landing-stage flow-root min-h-screen">
        <Header />
        <main id="main-content">
          <Hero />
          <StatsSection />
          <WorkflowSection />
          <FeaturesSection />
          <FreePricing />
          <CTASection />
        </main>
        <Footer />
      </div>
    </>
  );
}
