import type { Metadata } from "next";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { GalleryView } from "@/features/gallery/components/gallery-view";

export const metadata: Metadata = {
  title: "Public Notebook Gallery",
  description:
    "Explore publicly shared ML notebooks and starter pipelines built with Omnix.",
};

export default function GalleryPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <GalleryView />
      <Footer />
    </div>
  );
}
