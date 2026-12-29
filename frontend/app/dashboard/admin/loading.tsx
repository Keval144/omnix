import { Skeleton } from "@/components/shadcn-ui/skeleton";

const KPI_KEYS = ["kpi-1", "kpi-2", "kpi-3", "kpi-4", "kpi-5", "kpi-6"];
const ROW_KEYS = ["row-1", "row-2", "row-3", "row-4"];
const BAR_KEYS = ["bar-1", "bar-2", "bar-3", "bar-4"];

export default function AdminLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-7 w-40 max-w-full sm:w-52" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-24 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {KPI_KEYS.map((key) => (
          <div
            key={key}
            className="space-y-2.5 rounded-xl border bg-card p-3.5 sm:p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <Skeleton className="h-3.5 w-16 sm:w-20" />
              <Skeleton className="h-7 w-7 shrink-0 rounded-lg sm:h-8 sm:w-8" />
            </div>
            <Skeleton className="h-6 w-14 sm:h-7 sm:w-20" />
            <Skeleton className="h-3 w-full max-w-[7.5rem]" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-3.5 sm:p-4">
          <Skeleton className="mb-3 h-4 w-36" />
          <Skeleton className="h-36 w-full rounded-lg sm:h-44" />
        </div>
        <div className="rounded-xl border bg-card p-3.5 sm:p-4">
          <Skeleton className="mb-3 h-4 w-40" />
          <Skeleton className="h-36 w-full rounded-lg sm:h-44" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-3 rounded-xl border bg-card p-3.5 sm:p-4 lg:col-span-2">
          <Skeleton className="h-4 w-40" />
          <div className="space-y-2.5">
            {ROW_KEYS.map((key) => (
              <Skeleton key={key} className="h-11 w-full rounded-lg" />
            ))}
          </div>
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-3.5 sm:p-4">
          <Skeleton className="h-4 w-32" />
          <div className="space-y-3">
            {BAR_KEYS.map((key) => (
              <div key={key} className="space-y-1.5">
                <div className="flex justify-between gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-3 w-12" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
