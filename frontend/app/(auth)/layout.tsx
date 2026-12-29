import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ThemeSwitch } from "@/components/common/theme-switch";
import { Button } from "@/components/shadcn-ui/button";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="landing-stage relative flex min-h-screen flex-col overflow-x-clip">
      {/* Pure obsidian backdrop with soft layered emerald aura behind the card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 z-0 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/18 blur-[120px] dark:bg-primary/22"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[56%] top-[44%] z-0 h-[18rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-chart-2/10 blur-[100px] dark:bg-chart-2/12"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-44 left-1/2 z-0 h-[18rem] w-[42rem] max-w-[140vw] -translate-x-1/2 rounded-full bg-primary/14 blur-[110px] dark:bg-primary/16"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 z-0 h-[16rem] w-[34rem] max-w-[130vw] -translate-x-1/2 rounded-full bg-primary/10 blur-[100px] dark:bg-primary/12"
      />

      <header className="absolute inset-x-0 top-0 z-30 flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-10">
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link href="/" />}
          className="gap-1.5 text-[var(--stage-muted)] hover:bg-[var(--stage-card-muted)] hover:text-[var(--stage-fg)]"
        >
          <ArrowLeft className="size-4" />
          Back to home
        </Button>

        <ThemeSwitch
          variant="outline"
          tooltipSide="bottom"
          tooltipAlign="end"
          className="border-[var(--stage-border-strong)] bg-[var(--stage-card)]/70 text-[var(--stage-fg)] backdrop-blur-md hover:bg-[var(--stage-card-muted)]"
        />
      </header>

      <main className="relative z-20 flex min-h-screen flex-1 items-center justify-center px-4 py-20 sm:px-6">
        <div className="animate-rise flex w-full max-w-[420px] items-center justify-center">
          {children}
        </div>
      </main>
    </div>
  );
}
