import { LoadingSpinner } from "@/components/common/loading-spinner";

export default function ChatLoading() {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <LoadingSpinner size="lg" text="Loading chat..." />
    </div>
  );
}
