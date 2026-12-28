"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { ChatPageView } from "@/features/chat/components/chat-page-view";
import { authenticatedJsonFetch } from "@/lib/api";

/**
 * Resolves legacy /dashboard/chat/[id] links (session_id or project_id)
 * directly into the unified streaming ChatPageView.
 */
export function ChatRouteResolver({ chatId }: { chatId: string }) {
  const router = useRouter();
  const [resolvedProjectId, setResolvedProjectId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    async function resolve() {
      let targetProjectId = chatId;
      try {
        const session = await authenticatedJsonFetch<{ project_id: string }>(
          `/chat/session/${chatId}`,
        );
        if (session?.project_id) {
          targetProjectId = session.project_id;
        }
      } catch {
        // Treat id as a project_id when no matching session exists.
      }
      if (cancelled) return;
      setResolvedProjectId(targetProjectId);
      router.replace(
        `/dashboard/chat?project_id=${encodeURIComponent(targetProjectId)}`,
      );
    }
    void resolve();
    return () => {
      cancelled = true;
    };
  }, [chatId, router]);

  if (!resolvedProjectId) {
    return (
      <div className="flex h-full min-h-48 items-center justify-center">
        <LoadingSpinner size="md" text="Opening workspace..." />
      </div>
    );
  }

  return <ChatPageView projectIdOverride={resolvedProjectId} />;
}
