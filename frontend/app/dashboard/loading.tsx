import { Skeleton } from "@/components/shadcn-ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="flex-1 space-y-4 p-3 pt-4 sm:space-y-6 sm:p-6">
      <Skeleton className="h-8 w-36 max-w-full sm:w-44" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl sm:col-span-2 lg:col-span-1" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-5">
        <Skeleton className="h-56 rounded-xl sm:h-72 lg:col-span-2" />
        <Skeleton className="h-56 rounded-xl sm:h-72 lg:col-span-3" />
      </div>
    </div>
  );
}
