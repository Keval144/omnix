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
    "Upload CSV, Excel, Parquet, images, audio, video, or .zip bundles (up to 400 MiB), get verified SQL/Python answers grounded in 22 curated ML & DL guides, and generate executable Jupyter (.ipynb) notebooks.",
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
