"use client";

import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Coins,
  Command,
  Globe,
  LayoutDashboard,
  Moon,
  ScrollText,
  Search,
  Sun,
  Users,
  Video,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import {
  type CommandPaletteAction,
  type CommandPaletteGroup,
  useCommandActions,
} from "@/lib/command-actions";

const GROUP_ORDER: CommandPaletteGroup[] = [
  "Admin",
  "Workspace",
  "Projects",
  "Dataset",
  "Notebook",
  "Navigation",
  "Preferences",
];

export function CommandPaletteDialog({
  open,
  onOpenChange,
  isAdmin = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isAdminMode = isAdmin && pathname.startsWith("/dashboard/admin");
  const { resolvedTheme, setTheme } = useTheme();
  const dynamicActions = useCommandActions();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const items = useMemo<CommandPaletteAction[]>(() => {
    const themeItem: CommandPaletteAction = {
      id: "theme",
      label:
        resolvedTheme === "dark"
          ? "Switch to Light Mode"
          : "Switch to Dark Mode",
      description: "Toggle color theme",
      group: "Preferences",
      icon: resolvedTheme === "dark" ? Sun : Moon,
      action: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
    };

    if (isAdminMode) {
      return [
        {
          id: "admin-overview",
          label: "Admin Overview",
          description: "Live KPIs, signups, and abuse watchlist",
          group: "Admin",
          icon: Activity,
          action: () => router.push("/dashboard/admin"),
        },
        {
          id: "admin-users",
          label: "Users & Moderation",
          description: "Inspect users, sessions, and ban controls",
          group: "Admin",
          icon: Users,
          action: () => router.push("/dashboard/admin/users"),
        },
        {
          id: "admin-tokens",
          label: "Token & Abuse",
          description: "Token consumption, cost estimates, and spike alerts",
          group: "Admin",
          icon: Coins,
          action: () => router.push("/dashboard/admin/tokens"),
        },
        {
          id: "admin-analytics",
          label: "Analytics & Geo",
          description: "PostHog countries, cities, devices, and funnels",
          group: "Admin",
          icon: Globe,
          action: () => router.push("/dashboard/admin/analytics"),
        },
        {
          id: "admin-replays",
          label: "Session Replays",
          description: "Watch recorded user sessions in-app",
          group: "Admin",
          icon: Video,
          action: () => router.push("/dashboard/admin/replays"),
        },
        {
          id: "admin-errors",
          label: "Errors & Exceptions",
          description: "Grouped PostHog exceptions with replay links",
          group: "Admin",
          icon: AlertTriangle,
          action: () => router.push("/dashboard/admin/errors"),
        },
        {
          id: "admin-audit",
          label: "Audit Logs",
          description: "Persistent trail of admin moderation and alerts",
          group: "Admin",
          icon: ScrollText,
          action: () => router.push("/dashboard/admin/audit"),
        },
        {
          id: "switch-to-user",
          label: "Switch to User Mode",
          description: "Return to your personal Omnix workspace",
          group: "Navigation",
          icon: ArrowLeftRight,
          action: () => router.push("/dashboard"),
        },
        themeItem,
      ];
    }

    const userBaseItems: CommandPaletteAction[] = [
      {
        id: "dashboard",
        label: "Go to Dashboard",
        description: "Manage projects and upload datasets",
        group: "Navigation",
        icon: LayoutDashboard,
        action: () => router.push("/dashboard"),
      },
      ...(isAdmin
        ? [
            {
              id: "switch-to-admin",
              label: "Switch to Admin Mode",
              description: "Open the admin console, users & analytics",
              group: "Navigation" as const,
              icon: ArrowLeftRight,
              action: () => router.push("/dashboard/admin"),
            },
          ]
        : []),
      themeItem,
    ];

    // Keep user command palette strictly free of any admin actions.
    const userDynamic = dynamicActions.filter((a) => a.group !== "Admin");
    const combined = [...userDynamic, ...userBaseItems];
    return combined.sort((a, b) => {
      const ga = GROUP_ORDER.indexOf(a.group ?? "Navigation");
      const gb = GROUP_ORDER.indexOf(b.group ?? "Navigation");
      return ga - gb;
    });
  }, [dynamicActions, isAdmin, isAdminMode, resolvedTheme, router, setTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.group?.toLowerCase().includes(q),
    );
  }, [items, query]);

  const safeActiveIndex =
    filtered.length > 0 && activeIndex < filtered.length ? activeIndex : 0;

  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-cmd-idx="${safeActiveIndex}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [open, safeActiveIndex]);

  const runItem = (item: CommandPaletteAction | undefined) => {
    if (!item || item.disabled) return;
    onOpenChange(false);
    setQuery("");
    item.action();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-full max-w-[calc(100%-2rem)] gap-0 overflow-hidden rounded-lg border-border/80 bg-card p-0 shadow-2xl sm:max-w-xl"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>
            {isAdminMode ? "Admin Command Palette" : "Command Palette"}
          </DialogTitle>
          <DialogDescription>
            {isAdminMode
              ? "Jump between admin pages, moderation tools, PostHog analytics, and session replays."
              : "Quickly switch workspace tabs, filter data, run notebook cells, download exports, or toggle theme."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2.5 border-b border-border/80 px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (filtered.length === 0) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % filtered.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex(
                  (prev) => (prev - 1 + filtered.length) % filtered.length,
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                runItem(filtered[safeActiveIndex]);
              }
            }}
            placeholder={
              isAdminMode
                ? "Type an admin command or page..."
                : "Type a command, tab, or action..."
            }
            aria-label={
              isAdminMode ? "Search admin commands" : "Search commands"
            }
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close command palette"
            className="shrink-0 cursor-pointer rounded border border-border/80 bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            ESC
          </button>
        </div>
        <div ref={listRef} className="max-h-[420px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              No matching commands found.
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon ?? Command;
              const prevGroup = idx > 0 ? filtered[idx - 1]?.group : undefined;
              const showHeader = item.group && item.group !== prevGroup;
              const isSelected = idx === safeActiveIndex;

              return (
                <div key={item.id}>
                  {showHeader && (
                    <div className="mt-1.5 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-muted-foreground/75 uppercase first:mt-0">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-cmd-idx={idx}
                    disabled={item.disabled}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runItem(item)}
                    className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none ${
                      item.disabled
                        ? "cursor-not-allowed opacity-45"
                        : isSelected
                          ? "cursor-pointer bg-accent text-accent-foreground"
                          : "cursor-pointer hover:bg-accent hover:text-accent-foreground"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{item.label}</div>
                        {item.description && (
                          <div className="truncate text-xs text-muted-foreground">
                            {item.description}
                          </div>
                        )}
                      </div>
                    </div>
                    {item.shortcut && (
                      <kbd className="shrink-0 rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border/80 bg-muted/25 px-4 py-2 text-[11px] text-muted-foreground">
          <span>↑↓ navigate · ↵ run · esc close</span>
          <span>⌘/Ctrl + K</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
