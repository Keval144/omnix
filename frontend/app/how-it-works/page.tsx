import type { Metadata } from "next";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { SmoothScroll } from "@/components/providers/smooth-scroll";
import { HowItWorksView } from "@/features/how-it-works";
import { HowItWorksSubNav } from "@/features/how-it-works/components/sub-nav";

export const metadata: Metadata = {
  title: "How It Works & Architecture",
  description:
    "An easy-to-understand overview of how Omnix works end-to-end, its system architecture, and the technical decisions behind the platform.",
};

export default function HowItWorksPage() {
  return (
    <SmoothScroll>
      <Header />
      <HowItWorksSubNav />
      <main>
        <HowItWorksView />
      </main>
      <Footer />
    </SmoothScroll>
  );
}
