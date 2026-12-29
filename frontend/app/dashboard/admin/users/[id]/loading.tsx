import { Skeleton } from "@/components/shadcn-ui/skeleton";

const KPI_KEYS = ["k1", "k2", "k3", "k4"];
const ITEM_KEYS = ["i1", "i2", "i3"];

export default function AdminUserDetailLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-4 w-28" />

        {/* Profile header card */}
        <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-3.5">
            <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-6 w-36" />
                <Skeleton className="h-5 w-14 rounded" />
              </div>
              <Skeleton className="h-4 w-52" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-8 w-24 rounded-md" />
            <Skeleton className="h-8 w-28 rounded-md" />
            <Skeleton className="h-8 w-20 rounded-md" />
          </div>
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {KPI_KEYS.map((key) => (
          <div key={key} className="space-y-2 rounded-xl border bg-card p-4">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>

      {/* Sessions & Projects cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <Skeleton className="h-4 w-32" />
          {ITEM_KEYS.map((k) => (
            <Skeleton key={k} className="h-12 w-full rounded-lg" />
          ))}
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <Skeleton className="h-4 w-28" />
          {ITEM_KEYS.map((k) => (
            <Skeleton key={k} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>

      {/* Recent token logs card */}
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-4 w-40" />
        <div className="space-y-2">
          {ITEM_KEYS.map((k) => (
            <Skeleton key={k} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
