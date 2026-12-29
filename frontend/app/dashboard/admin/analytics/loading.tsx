import { Skeleton } from "@/components/shadcn-ui/skeleton";

const KPI_KEYS = ["k1", "k2", "k3", "k4"];
const LIST_KEYS = ["l1", "l2", "l3", "l4", "l5"];
const TRI_KEYS = ["t1", "t2", "t3"];

export default function AdminAnalyticsLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-4 w-full max-w-lg" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-36 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        {KPI_KEYS.map((k) => (
          <div key={k} className="space-y-2 rounded-xl border bg-card p-4">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-7 w-16" />
          </div>
        ))}
      </div>

      {/* Full-width World Geo Map */}
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-64 w-full rounded-lg sm:h-80" />
      </div>

      {/* Top Countries & Cities */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {["countries", "cities"].map((section) => (
          <div
            key={section}
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            <Skeleton className="h-4 w-32" />
            {LIST_KEYS.map((k) => (
              <div key={k} className="space-y-1.5">
                <div className="flex justify-between">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-10" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* 3-col Devices / Browsers / Referrers */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {TRI_KEYS.map((k) => (
          <div key={k} className="space-y-3 rounded-xl border bg-card p-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-24 w-full rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}
