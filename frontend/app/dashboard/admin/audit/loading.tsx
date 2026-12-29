import { Skeleton } from "@/components/shadcn-ui/skeleton";

const PILL_KEYS = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
const ROW_KEYS = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"];

export default function AdminAuditLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-4 w-full max-w-lg" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>

      {/* Action filter pill strip */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/40 p-1">
        {PILL_KEYS.map((k) => (
          <Skeleton key={k} className="h-6 w-20 rounded-md" />
        ))}
      </div>

      {/* Audit events table */}
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-4 w-36" />
        <div className="divide-y">
          {ROW_KEYS.map((k) => (
            <div key={k} className="flex items-center gap-4 py-2.5">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-5 w-24 rounded" />
              <Skeleton className="h-3.5 flex-1" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
