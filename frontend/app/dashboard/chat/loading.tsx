import { Skeleton } from "@/components/shadcn-ui/skeleton";

export default function ChatLoading() {
  return (
    <div className="flex h-full min-h-0 w-full gap-3 py-2 pt-3">
      <Skeleton className="hidden h-full w-72 shrink-0 rounded-lg xl:block" />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background">
        <div className="flex h-13 items-center justify-between border-b px-4">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-8 w-56 rounded-lg" />
        </div>
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-6">
          <Skeleton className="ml-auto h-12 w-2/3 rounded-2xl" />
          <Skeleton className="h-24 w-5/6 rounded-2xl" />
          <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
        </div>
        <div className="mx-auto w-full max-w-3xl p-4">
          <Skeleton className="h-14 w-full rounded-[22px]" />
        </div>
      </div>
    </div>
  );
}
