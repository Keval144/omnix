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
  alternates: {
    canonical: "/",
  },
};

const LANDING_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: "Omnix",
      url: "https://omnix.easelabs.in/",
    },
    {
      "@type": "Organization",
      name: "Omnix",
      url: "https://omnix.easelabs.in/",
      logo: "https://omnix.easelabs.in/logo.png",
    },
    {
      "@type": "SoftwareApplication",
      name: "Omnix",
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      url: "https://omnix.easelabs.in/",
      description:
        "AI-powered data science & ML workspace for tabular and multimodal datasets with browser-side Pyodide execution and executable Jupyter (.ipynb) notebook export.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
    },
  ],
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
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD with < escaped
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(LANDING_JSON_LD).replace(/</g, "\\u003c"),
          }}
        />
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
