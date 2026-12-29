import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CommandPalette } from "@/components/common/command-palette";
import { ThemeSwitch } from "@/components/common/theme-switch";
import { BreadcrumbNav } from "@/components/layout/breadcrumb-nav";
import { CurrentUserProvider } from "@/components/providers/current-user-provider";
import { Skeleton } from "@/components/shadcn-ui/skeleton";
import { AppSidebar } from "@/features/dashboard/components/app-sidebar";
import { ImpersonationBanner } from "@/features/dashboard/components/impersonation-banner";
import {
  getImpersonationStateFromSession,
  getSessionImpersonatedBy,
  getUserBanState,
  isUserAdminInDb,
} from "@/lib/admin/auth";
import { getSession } from "@/lib/get-session";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Manage your Omnix projects and AI-generated notebooks",
  robots: { index: false, follow: false },
};

function DashboardShellFallback() {
  return (
    <div className="flex h-dvh w-full bg-background">
      <div className="hidden w-64 shrink-0 border-r bg-sidebar p-4 xl:flex xl:flex-col xl:gap-4">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <div className="mt-2 space-y-2">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-4/5" />
          <Skeleton className="h-7 w-3/4" />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between border-b px-4">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-8 w-8 rounded-md" />
        </div>
        <div className="flex-1 p-4">
          <Skeleton className="h-full w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

async function DashboardShell({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";

  const session = await getSession();

  if (!session) {
    redirect("/sign-in");
  }

  const user = session.user;
  const banState = await getUserBanState(user.id);
  if (banState.banned) {
    redirect("/banned");
  }
  const impersonation = await getImpersonationStateFromSession(
    getSessionImpersonatedBy(
      session.session as { impersonatedBy?: string | null },
    ),
  );
  const isAdmin = !impersonation.active && (await isUserAdminInDb(user.id));

  const safeUser = {
    id: user.id,
    name: user.name ?? "",
    email: user.email ?? "",
    avatar: user.image ?? "",
  };

  return (
    <CurrentUserProvider user={safeUser}>
      <AppSidebar
        defaultOpen={defaultOpen}
        user={safeUser}
        isAdmin={isAdmin}
        impersonation={impersonation}
      >
        <CommandPalette isAdmin={isAdmin} />
        <div className="flex h-dvh w-full min-w-0 flex-col overflow-x-hidden bg-background">
          {impersonation.active && (
            <ImpersonationBanner
              targetEmail={safeUser.email}
              adminEmail={impersonation.adminEmail}
            />
          )}
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border/80 bg-background px-2 pt-[env(safe-area-inset-top)] transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 sm:px-4">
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
          <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden p-2 pt-0 sm:p-3 sm:pt-0 xl:p-4 xl:pt-0">
            <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden rounded-lg">
              {children}
            </div>
          </div>
        </div>
      </AppSidebar>
    </CurrentUserProvider>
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
