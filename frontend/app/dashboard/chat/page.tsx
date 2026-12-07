import { Suspense } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { ChatPageView } from "@/features/chat/components/chat-page-view";

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[60vh] items-center justify-center">
          <LoadingSpinner size="lg" />
        </div>
      }
    >
      <ChatPageView />
    </Suspense>
  );
}
