import { Skeleton } from "@/components/shadcn-ui/skeleton";

const FILTER_PILLS = ["all", "act", "ban", "adm", "goo", "git", "eml"];
const ROW_KEYS = ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10"];
const MOBILE_KEYS = ["m1", "m2", "m3", "m4", "m5"];

export default function AdminUsersLoading() {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Skeleton className="h-7 w-44 sm:w-52" />
          <Skeleton className="h-4 w-full max-w-lg" />
        </div>
        <Skeleton className="h-8 w-24 rounded-md" />
      </div>

      {/* Search + filter pills + sort/export toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Skeleton className="h-9 w-full rounded-md lg:max-w-sm" />
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-1 rounded-lg border bg-muted/40 p-1">
            {FILTER_PILLS.map((k) => (
              <Skeleton key={k} className="h-6 w-14 rounded-md" />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-36 rounded-md" />
            <Skeleton className="h-8 w-28 rounded-md" />
          </div>
        </div>
      </div>

      {/* Mobile card skeleton */}
      <div className="space-y-2.5 md:hidden">
        {MOBILE_KEYS.map((key) => (
          <div key={key} className="space-y-3 rounded-xl border bg-card p-3.5">
            <div className="flex items-center gap-2.5">
              <Skeleton className="h-4 w-4 rounded" />
              <Skeleton className="h-9 w-9 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-40" />
              </div>
              <Skeleton className="h-5 w-14 rounded-md" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-8 rounded-md" />
              <Skeleton className="h-8 rounded-md" />
              <Skeleton className="h-8 rounded-md" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop 10-row users table skeleton */}
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <div className="flex items-center gap-4 border-b bg-muted/30 px-3 py-2.5">
          <Skeleton className="h-3.5 w-4 rounded" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="ml-auto h-3 w-16" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-24" />
        </div>
        <div className="divide-y">
          {ROW_KEYS.map((key) => (
            <div key={key} className="flex items-center gap-4 px-3 py-3">
              <Skeleton className="h-3.5 w-3.5 shrink-0 rounded" />
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3 w-44" />
                </div>
              </div>
              <Skeleton className="h-5 w-12 rounded" />
              <Skeleton className="h-5 w-14 rounded" />
              <Skeleton className="h-3.5 w-8" />
              <Skeleton className="h-3.5 w-12" />
              <Skeleton className="h-3.5 w-12" />
              <Skeleton className="h-3.5 w-16" />
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-7 w-16 rounded-md" />
                <Skeleton className="h-7 w-16 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Pagination & per-page footer skeleton */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-7 w-44 rounded-lg" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-28 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>
    </div>
  );
}
