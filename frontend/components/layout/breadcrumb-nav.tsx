"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/shadcn-ui/breadcrumb";
import { Separator } from "@/components/shadcn-ui/separator";
import { SidebarTrigger } from "@/components/shadcn-ui/sidebar";

export function BreadcrumbNav() {
  const pathname = usePathname();

  const getBreadcrumbs = () => {
    const segments = pathname.split("/").filter(Boolean);
    const breadcrumbs: { label: string; href?: string }[] = [];

    // Keep Admin and User breadcrumbs completely separate (start at Admin Console).
    const startIdx =
      segments[0] === "dashboard" && segments[1] === "admin" ? 1 : 0;

    for (let i = startIdx; i < segments.length; i++) {
      const segment = segments[i];
      const href = `/${segments.slice(0, i + 1).join("/")}`;
      const isLast = i === segments.length - 1;

      let label = segment.charAt(0).toUpperCase() + segment.slice(1);

      if (segment === "dashboard") {
        label = "Dashboard";
      } else if (segment === "chat") {
        label = "Chats";
      } else if (segment === "admin") {
        label = "Admin Console";
      } else if (segment === "users") {
        label = "Users & Moderation";
      } else if (segment === "tokens") {
        label = "Token & Abuse";
      } else if (segment === "analytics") {
        label = "Analytics & Geo";
      } else if (segment === "replays") {
        label = "Session Replays";
      } else if (segment === "errors") {
        label = "Errors";
      } else if (segment === "sign-in") {
        label = "Sign In";
      } else if (segment === "sign-up") {
        label = "Sign Up";
      } else if (segment.length > 24) {
        label = `${segment.slice(0, 8)}…`;
      }

      breadcrumbs.push({
        label,
        href: isLast ? undefined : href,
      });
    }

    return breadcrumbs;
  };

  const breadcrumbs = getBreadcrumbs();

  return (
    <>
      <SidebarTrigger className="-ml-1 shrink-0" />
      <Separator orientation="vertical" className="mr-2 mt-2 h-4 shrink-0" />
      <Breadcrumb className="min-w-0 overflow-hidden">
        <BreadcrumbList className="flex-nowrap overflow-hidden">
          {breadcrumbs.map((crumb, index) => (
            <div key={crumb.label} className="flex min-w-0 items-center">
              {index > 0 && (
                <BreadcrumbSeparator className="mx-1.5 shrink-0 sm:mx-2" />
              )}
              <BreadcrumbItem className="min-w-0">
                {crumb.href ? (
                  <BreadcrumbLink
                    className="truncate"
                    render={<Link href={crumb.href} />}
                  >
                    {crumb.label}
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage className="truncate">
                    {crumb.label}
                  </BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </div>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </>
  );
}
