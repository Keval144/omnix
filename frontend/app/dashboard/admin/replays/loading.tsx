import { Skeleton } from "@/components/shadcn-ui/skeleton";

const ROW_KEYS = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"];

export default function AdminReplaysLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>

      <div className="space-y-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-4 w-44" />
        <div className="flex items-center gap-4 border-b pb-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-32" />
          <Skeleton className="ml-auto h-3 w-16" />
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-16" />
        </div>
        <div className="divide-y">
          {ROW_KEYS.map((k) => (
            <div key={k} className="flex items-center gap-4 py-2.5">
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-2.5 w-36" />
              </div>
              <Skeleton className="h-3 w-40" />
              <Skeleton className="ml-auto h-3.5 w-12" />
              <Skeleton className="h-3.5 w-10" />
              <Skeleton className="h-5 w-10 rounded" />
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-7 w-16 rounded-md" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
