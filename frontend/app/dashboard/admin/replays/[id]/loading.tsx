import { Skeleton } from "@/components/shadcn-ui/skeleton";

export default function AdminReplayDetailLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="space-y-3">
        <Skeleton className="h-4 w-36" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>

      {/* 16:9 Replay Player viewport */}
      <div className="overflow-hidden rounded-xl border bg-card">
        <Skeleton className="aspect-video w-full rounded-none" />
        <div className="flex items-center gap-3 border-t p-3">
          <Skeleton className="h-8 w-8 rounded-md" />
          <Skeleton className="h-2 flex-1 rounded-full" />
          <Skeleton className="h-4 w-16" />
        </div>
      </div>
    </div>
  );
}
