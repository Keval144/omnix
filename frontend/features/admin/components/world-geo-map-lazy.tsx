"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/shadcn-ui/skeleton";

const WorldGeoMapClient = dynamic(
  () =>
    import("@/features/admin/components/world-geo-map").then(
      (mod) => mod.WorldGeoMap,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3">
        <Skeleton className="aspect-[960/470] w-full rounded-lg" />
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-48 max-w-[60%]" />
          <Skeleton className="h-2.5 w-28" />
        </div>
      </div>
    ),
  },
);

export function WorldGeoMapLazy({
  countries,
}: {
  countries: Array<{ country: string; countryCode?: string; users: number }>;
}) {
  return <WorldGeoMapClient countries={countries} />;
}
