import { Skeleton } from "@/components/shadcn-ui/skeleton";

export default function ChatLoading() {
  return (
    <div className="flex h-full min-h-0 w-full gap-3 py-2 pt-3">
      <Skeleton className="hidden h-full w-72 shrink-0 rounded-lg xl:block" />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background">
        <div className="flex h-13 items-center justify-between gap-3 border-b px-3 sm:px-4">
          <Skeleton className="h-5 w-32 max-w-[50%] sm:w-44" />
          <Skeleton className="h-8 w-24 shrink-0 rounded-lg sm:w-56" />
        </div>
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-3 sm:gap-5 sm:p-6">
          <Skeleton className="ml-auto h-12 w-4/5 rounded-2xl sm:w-2/3" />
          <Skeleton className="h-20 w-full rounded-2xl sm:h-24 sm:w-5/6" />
          <Skeleton className="ml-auto h-10 w-3/5 rounded-2xl sm:w-1/2" />
        </div>
        <div className="mx-auto w-full max-w-3xl p-3 sm:p-4">
          <Skeleton className="h-12 w-full rounded-[22px] sm:h-14" />
        </div>
      </div>
    </div>
  );
}
