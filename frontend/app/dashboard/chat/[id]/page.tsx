import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { ChatRouteResolver } from "@/features/chat/components/chat-route-resolver";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const metadata: Metadata = {
  title: "Chat",
  description: "Chat with Omnix AI about your data and notebooks",
};

async function ChatBotRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChatRouteResolver chatId={id} />;
}

export default function ChatPage({ params }: PageProps) {
  return (
    <Suspense fallback={<LoadingSpinner text="Loading chat..." />}>
      <ChatBotRoute params={params} />
    </Suspense>
  );
}
