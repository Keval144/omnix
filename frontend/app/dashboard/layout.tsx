import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { ThemeSwitch } from "@/components/common/theme-switch";
import { BreadcrumbNav } from "@/components/layout/breadcrumb-nav";
import { AppSidebar } from "@/features/dashboard/components/app-sidebar";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Manage your Omnix projects and AI-generated notebooks",
};

function DashboardShellFallback() {
  return (
    <div className="flex h-dvh w-full items-center justify-center bg-background">
      <LoadingSpinner size="lg" />
    </div>
  );
}

async function DashboardShell({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/sign-in");
  }

  const user = session.user;

  const safeUser = {
    name: user.name ?? "",
    email: user.email ?? "",
    avatar: user.image ?? "",
  };

  return (
    <AppSidebar defaultOpen={defaultOpen} user={safeUser}>
      <div className="flex h-dvh w-full min-w-0 flex-col overflow-x-hidden bg-background">
        <header className="flex h-16 shrink-0 items-center gap-2 border-b px-2 pt-[env(safe-area-inset-top)] transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <BreadcrumbNav />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ThemeSwitch
              variant="ghost"
              tooltipSide="bottom"
              tooltipAlign="end"
            />
          </div>
        </header>
        <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden p-3 pt-0 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-4 sm:pt-0 sm:pb-4">
          <div className="flex flex-1 min-h-0 min-w-0 flex-col rounded-lg overflow-hidden">
            {children}
          </div>
        </div>
      </div>
    </AppSidebar>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardShellFallback />}>
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
