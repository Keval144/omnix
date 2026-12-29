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

export default function SharedWorkspacePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <LoadingSpinner text="Loading shared workspace..." />
        </div>
      }
    >
      <SharedWorkspaceLoader params={params} />
    </Suspense>
  );
}

async function SharedWorkspaceLoader({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let initialData: import("@/lib/api").SharedProjectResponse | null = null;
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "";
  if (baseUrl && token) {
    try {
      const res = await fetch(
        `${baseUrl.replace(/\/$/, "")}/projects/shared/${encodeURIComponent(token)}`,
        { method: "GET", next: { revalidate: 10 } },
      );
      if (res.ok) {
        initialData =
          (await res.json()) as import("@/lib/api").SharedProjectResponse;
      }
    } catch {
      // Fall back cleanly to client fetch inside ShareViewClient.
    }
  }
  return <ShareViewClient initialData={initialData} />;
}
