import type { LucideIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shadcn-ui/card";

interface StatsCardProps {
  title: string;
  value: string | number;
  max?: number;
  progress?: number;
  icon: LucideIcon;
  description?: string;
}

export function StatsCard({
  title,
  value,
  max,
  progress,
  icon: Icon,
  description,
}: StatsCardProps) {
  const pct =
    typeof progress === "number"
      ? Math.max(0, Math.min(100, progress))
      : max && max > 0
        ? Math.max(0, Math.min(100, (Number(value) / max) * 100))
        : 0;

  return (
    <Card className="flex h-full flex-col justify-between rounded-2xl border-border/80 bg-card transition-colors hover:border-primary/40">
      <CardHeader className="pb-2">
        <CardDescription className="flex items-center gap-1.5 text-xs font-medium">
          <Icon className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate">{title}</span>
        </CardDescription>
        <CardTitle className="font-mono text-3xl tracking-tight tabular-nums sm:text-[2rem]">
          {value}
          {max !== undefined && (
            <span className="ml-0.5 text-base font-normal text-muted-foreground sm:text-lg">
              /{max}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        {description && (
          <p className="truncate text-xs text-muted-foreground">
            {description}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
