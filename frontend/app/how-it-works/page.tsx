import type { Metadata } from "next";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { HowItWorksView } from "@/features/how-it-works";
import { HowItWorksSubNav } from "@/features/how-it-works/components/sub-nav";

export const metadata: Metadata = {
  title: "How It Works & Architecture",
  description:
    "An easy-to-understand overview of how Omnix works end-to-end, its system architecture, and the technical decisions behind the platform.",
};

export default function HowItWorksPage() {
  return (
    <div className="landing-stage flow-root min-h-screen">
      <Header />
      <HowItWorksSubNav />
      <main id="main-content">
        <HowItWorksView />
      </main>
      <Footer />
    </div>
  );
}
