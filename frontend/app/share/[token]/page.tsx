import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { ShareViewClient } from "./share-view-client";

export const metadata: Metadata = {
  title: "Shared Workspace",
  description: "Read-only shared notebook versions and chat.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      "max-snippet": 0,
    },
  },
};

export default function SharedWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <LoadingSpinner text="Loading shared workspace..." />
        </div>
      }
    >
      <ShareViewClient />
    </Suspense>
  );
}
