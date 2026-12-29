import { Skeleton } from "@/components/shadcn-ui/skeleton";

const KPI_KEYS = ["k1", "k2", "k3", "k4"];
const BAR_KEYS = ["b1", "b2", "b3", "b4", "b5"];
const ROW_KEYS = ["r1", "r2", "r3", "r4", "r5"];

export default function AdminTokensLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-36 rounded-md" />
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>

      {/* Discord alert controls strip */}
      <Skeleton className="h-12 w-full rounded-xl" />

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {KPI_KEYS.map((k) => (
          <div key={k} className="space-y-2 rounded-xl border bg-card p-4">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>

      {/* 2:1 Chart + Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-3 rounded-xl border bg-card p-4 lg:col-span-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-52 w-full rounded-lg" />
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <Skeleton className="h-4 w-40" />
          {BAR_KEYS.map((k) => (
            <div key={k} className="space-y-1.5">
              <div className="flex justify-between">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-3 w-12" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>

      {/* Top token consumers table */}
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-4 w-44" />
        <div className="space-y-2">
          {ROW_KEYS.map((k) => (
            <Skeleton key={k} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
