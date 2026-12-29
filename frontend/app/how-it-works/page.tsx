import type { Metadata } from "next";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { HowItWorksView } from "@/features/how-it-works";
import { HowItWorksSubNav } from "@/features/how-it-works/components/sub-nav";

export const metadata: Metadata = {
  title: "How It Works & Architecture",
  description:
    "An easy-to-understand overview of how Omnix works end-to-end, its system architecture, and the technical decisions behind the platform.",
  alternates: {
    canonical: "/how-it-works",
  },
  openGraph: {
    title: "How It Works & Architecture | Omnix",
    description:
      "End-to-end overview of Omnix architecture, caching, DuckDB/Parquet profiling, RAG grounding, and browser-side Pyodide execution.",
    url: "https://omnix.easelabs.in/how-it-works",
    type: "article",
  },
};

const HOW_IT_WORKS_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: "https://omnix.easelabs.in/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "How It Works",
          item: "https://omnix.easelabs.in/how-it-works",
        },
      ],
    },
    {
      "@type": "TechArticle",
      headline: "How Omnix Works & System Architecture",
      url: "https://omnix.easelabs.in/how-it-works",
      author: { "@type": "Organization", name: "Omnix" },
    },
  ],
};

export default function HowItWorksPage() {
  return (
    <div className="landing-stage flow-root min-h-screen">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD with < escaped
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HOW_IT_WORKS_JSON_LD).replace(/</g, "\\u003c"),
        }}
      />
      <Header />
      <HowItWorksSubNav />
      <main id="main-content">
        <HowItWorksView />
      </main>
      <Footer />
    </div>
  );
}
