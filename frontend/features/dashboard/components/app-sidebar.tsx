"use client";

import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronUp,
  Coins,
  Globe,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquare,
  Pencil,
  ScrollText,
  Search,
  ShieldCheck,
  Trash2,
  Undo2,
  User,
  Users,
  Video,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/common/logo";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/shadcn-ui/avatar";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/shadcn-ui/dropdown-menu";
import { Input } from "@/components/shadcn-ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/shadcn-ui/popover";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/shadcn-ui/sidebar";
import { NewChatModal } from "@/features/chat/components/new-chat-modal";
import { clearAuthTokenCache, type Project } from "@/lib/api";
import { authClient } from "@/lib/auth/client";
import {
  consumePendingDatasetCommand,
  consumePendingNotebookCommand,
  openCommandPalette,
  registerCommandActions,
} from "@/lib/command-actions";
import { handleApiError } from "@/lib/errors";
import {
  deleteProject,
  prefetchProjectWorkspace,
  renameProject,
  useProjects,
} from "@/lib/hooks";

const navItems = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
];

const adminNavItems = [
  { title: "Overview", url: "/dashboard/admin", icon: Activity, exact: true },
  {
    title: "Users & Moderation",
    url: "/dashboard/admin/users",
    icon: Users,
    exact: false,
  },
  {
    title: "Token & Abuse",
    url: "/dashboard/admin/tokens",
    icon: Coins,
    exact: false,
  },
  {
    title: "Analytics & Geo",
    url: "/dashboard/admin/analytics",
    icon: Globe,
    exact: false,
  },
  {
    title: "Session Replays",
    url: "/dashboard/admin/replays",
    icon: Video,
    exact: false,
  },
  {
    title: "Errors",
    url: "/dashboard/admin/errors",
    icon: AlertTriangle,
    exact: false,
  },
  {
    title: "Audit Logs",
    url: "/dashboard/admin/audit",
    icon: ScrollText,
    exact: false,
  },
];

/** Mounted ONLY in User mode so useProjects() and project dialogs never run in Admin mode. */
function UserSidebarContent() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentProjectId = searchParams.get("project_id");
  const { projects, isLoading, refresh } = useProjects();
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId) {
      requestAnimationFrame(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      });
    }
  }, [editingId]);

  useEffect(() => {
    return registerCommandActions(
      "sidebar-projects",
      projects.map((project) => {
        const label =
          project.metadata?.name || project.project_slug || "Untitled Chat";
        const parts: string[] = [];
        if (project.dataset_file_name) parts.push(project.dataset_file_name);
        else if (project.dataset_path) parts.push("Dataset ready");
        else parts.push("No dataset yet");
        if (project.notebook_path) parts.push("Notebook ready");

        return {
          id: `project-${project.project_id}`,
          label,
          description: parts.join(" · "),
          group: "Projects",
          icon: MessageSquare,
          action: () =>
            router.push(`/dashboard/chat?project_id=${project.project_id}`),
        };
      }),
    );
  }, [projects, router]);

  const filteredProjects = projects.filter((project) => {
    const name =
      project.metadata?.name || project.project_slug || "Untitled Chat";
    return name.toLowerCase().includes(searchQuery.toLowerCase());
  });

  const startEditing = (project: Project, currentName: string) => {
    setEditingId(project.project_id);
    setEditingName(currentName);
  };

  const cancelEditing = () => {
    if (isSavingRename) return;
    setEditingId(null);
    setEditingName("");
  };

  const handleSaveRename = async (project: Project) => {
    const trimmed = editingName.trim();
    const currentName =
      project.metadata?.name || project.project_slug || "Untitled Chat";
    if (!trimmed) {
      toast.error("Project name cannot be empty");
      return;
    }
    if (trimmed === currentName) {
      setEditingId(null);
      setEditingName("");
      return;
    }
    setIsSavingRename(true);
    try {
      await renameProject(project.project_id, trimmed);
      await refresh();
      toast.success("Project renamed");
      setEditingId(null);
      setEditingName("");
    } catch (error) {
      handleApiError(error, "Failed to rename project");
    } finally {
      setIsSavingRename(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    const targetId = deleteTarget.project_id;
    try {
      await deleteProject(targetId);
      await refresh();
      toast.success("Project deleted");
      setDeleteTarget(null);
      if (currentProjectId === targetId) {
        router.push("/dashboard");
      }
    } catch (error) {
      handleApiError(error, "Failed to delete project");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div className="border-b p-2 pl-4">
        <SidebarMenu>
          {navItems.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                isActive={pathname === item.url && !currentProjectId}
                render={<Link href={item.url} className="cursor-pointer" />}
              >
                <item.icon className="h-4 w-4" />
                <span>{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </div>

      <div className="flex flex-col gap-4 p-4">
        <NewChatModal onChatCreated={refresh} />

        <div className="relative">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search chats..."
            className="w-full bg-background pl-9"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 px-4">
        <div className="flex flex-col gap-1 pb-4">
          <span className="px-2 py-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Recent Chats
          </span>

          {isLoading ? (
            <div className="flex items-center justify-center p-4">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="px-2 py-4 text-center text-sm text-muted-foreground">
              No chats found
            </div>
          ) : (
            <SidebarMenu>
              {filteredProjects.map((project) => {
                const itemName =
                  project.metadata?.name ||
                  project.project_slug ||
                  "Untitled Chat";
                const isEditing = editingId === project.project_id;
                const isActive =
                  pathname === "/dashboard/chat" &&
                  currentProjectId === project.project_id;

                if (isEditing) {
                  return (
                    <SidebarMenuItem key={project.project_id} className="mb-1">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveRename(project);
                        }}
                        className="flex items-center gap-1.5 rounded-md border border-primary/50 bg-background px-2 py-1"
                      >
                        <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <Input
                          ref={editInputRef}
                          type="text"
                          value={editingName}
                          disabled={isSavingRename}
                          aria-label="Rename project"
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEditing();
                            }
                          }}
                          className="h-6 min-w-0 flex-1 border-0 bg-transparent px-1 text-xs shadow-none focus-visible:ring-0"
                        />
                        <button
                          type="submit"
                          disabled={isSavingRename || !editingName.trim()}
                          aria-label="Save project name"
                          title="Save (Enter)"
                          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-emerald-600 hover:bg-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-400"
                        >
                          {isSavingRename ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isSavingRename}
                          onClick={cancelEditing}
                          aria-label="Cancel rename"
                          title="Cancel (Esc)"
                          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    </SidebarMenuItem>
                  );
                }

                return (
                  <SidebarMenuItem
                    key={project.project_id}
                    className="group/item relative mb-1"
                  >
                    <SidebarMenuButton
                      isActive={isActive}
                      className="h-7.5 px-2 pr-14"
                      render={
                        <Link
                          href={`/dashboard/chat?project_id=${project.project_id}`}
                          onPointerEnter={() =>
                            prefetchProjectWorkspace(
                              project.project_id,
                              Boolean(project.dataset_path),
                            )
                          }
                          onFocus={() =>
                            prefetchProjectWorkspace(
                              project.project_id,
                              Boolean(project.dataset_path),
                            )
                          }
                          onTouchStart={() =>
                            prefetchProjectWorkspace(
                              project.project_id,
                              Boolean(project.dataset_path),
                            )
                          }
                        />
                      }
                    >
                      <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{itemName}</span>
                    </SidebarMenuButton>
                    <div className="pointer-events-auto absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-0.5 opacity-100 transition-opacity lg:pointer-events-none lg:opacity-0 lg:group-hover/item:pointer-events-auto lg:group-hover/item:opacity-100 lg:group-focus-within/item:pointer-events-auto lg:group-focus-within/item:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          startEditing(project, itemName);
                        }}
                        aria-label={`Rename ${itemName}`}
                        title="Rename project"
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground xl:h-6 xl:w-6"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDeleteTarget(project);
                        }}
                        aria-label={`Delete ${itemName}`}
                        title="Delete project"
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive xl:h-6 xl:w-6"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          )}
        </div>
      </ScrollArea>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription>
              This will permanently delete{" "}
              <span className="font-medium text-foreground">
                {deleteTarget?.metadata?.name ||
                  deleteTarget?.project_slug ||
                  "this project"}
              </span>{" "}
              along with its datasets, chat history, and notebooks.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="cursor-pointer"
              disabled={isDeleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="cursor-pointer gap-1.5"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function AdminSidebarContent({ pathname }: { pathname: string }) {
  const router = useRouter();
  useEffect(() => {
    // Warm route chunks for instant 1 -> 2 -> 1 admin tab switching.
    for (const item of adminNavItems) {
      router.prefetch(item.url);
    }
  }, [router]);

  return (
    <div className="flex flex-col gap-1 p-3">
      <span className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Admin Console
      </span>
      <SidebarMenu>
        {adminNavItems.map((item) => {
          const isActive = item.exact
            ? pathname === item.url
            : pathname === item.url || pathname.startsWith(`${item.url}/`);
          return (
            <SidebarMenuItem key={item.title} className="mb-0.5">
              <SidebarMenuButton
                isActive={isActive}
                render={
                  <Link
                    href={item.url}
                    prefetch={true}
                    onPointerEnter={() => router.prefetch(item.url)}
                    onFocus={() => router.prefetch(item.url)}
                    className="cursor-pointer"
                  />
                }
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </div>
  );
}

interface ImpersonationProps {
  active: boolean;
  impersonatedBy: string | null;
  adminEmail: string | null;
  adminName: string | null;
}

interface QuickUserItem {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string | null;
  banned: boolean;
}

function AdminSwitchPopover({
  isAdminMode,
  currentUserId,
}: {
  isAdminMode: boolean;
  currentUserId: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<QuickUserItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const trimmedQuery = query.trim();
  const hasMinQuery = trimmedQuery.length >= 2;

  useEffect(() => {
    if (!open || !hasMinQuery) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          search: trimmedQuery,
          filter: "active",
          sort: "newest",
          page: "1",
          pageSize: "10",
        });
        const res = await fetch(`/api/admin/users?${qs.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { users?: QuickUserItem[] };
        setUsers(
          (data.users ?? []).filter((u) => u.id !== currentUserId && !u.banned),
        );
      } catch (err) {
        if ((err as { name?: string }).name !== "AbortError") {
          setUsers([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setHasSearched(true);
        }
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, hasMinQuery, trimmedQuery, currentUserId]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setLoading(false);
    }
  };

  const handleImpersonate = async (target: QuickUserItem) => {
    setSwitchingId(target.id);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: target.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Failed to switch user");
        setSwitchingId(null);
        return;
      }
      clearAuthTokenCache();
      setOpen(false);
      toast.success(`Now viewing as ${target.email}`);
      window.location.assign("/dashboard");
    } catch {
      toast.error("Network error switching user");
      setSwitchingId(null);
    }
  };

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <Popover open={open} onOpenChange={handleOpenChange}>
          <PopoverTrigger
            render={
              <SidebarMenuButton className="h-9 cursor-pointer justify-between rounded-lg border border-border/70 bg-muted/40 px-3 text-xs font-medium hover:bg-muted">
                <span className="flex items-center gap-2">
                  {isAdminMode ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  ) : (
                    <User className="h-3.5 w-3.5 text-primary" />
                  )}
                  <span>
                    {isAdminMode ? "Admin · Switch User" : "Switch Mode / User"}
                  </span>
                </span>
                <ArrowLeftRight className="h-3.5 w-3.5 text-muted-foreground" />
              </SidebarMenuButton>
            }
          />
          <PopoverContent
            side="top"
            align="start"
            className="w-[calc(100vw-2rem)] max-w-72 p-2"
          >
            <div className="space-y-1">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Workspace Mode
              </div>
              <Link
                href="/dashboard/admin"
                onClick={() => setOpen(false)}
                className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition hover:bg-muted ${
                  isAdminMode ? "bg-primary/10 text-primary" : ""
                }`}
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin Console
                </span>
                {isAdminMode && <Check className="h-3.5 w-3.5" />}
              </Link>
              <Link
                href="/dashboard"
                onClick={() => setOpen(false)}
                className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition hover:bg-muted ${
                  !isAdminMode ? "bg-primary/10 text-primary" : ""
                }`}
              >
                <span className="flex items-center gap-2">
                  <User className="h-3.5 w-3.5" />
                  My User Workspace
                </span>
                {!isAdminMode && <Check className="h-3.5 w-3.5" />}
              </Link>
            </div>

            <div className="my-2 h-px bg-border" />

            <div className="space-y-2">
              <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Use As User (Impersonate)
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder="Search users (min 2 chars)..."
                  value={query}
                  onChange={(e) => {
                    const next = e.target.value;
                    setQuery(next);
                    if (next.trim().length < 2) {
                      setUsers([]);
                      setLoading(false);
                      setHasSearched(false);
                    }
                  }}
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="max-h-48 space-y-0.5 overflow-y-auto pr-0.5">
                {!hasMinQuery ? (
                  <p className="py-3 text-center text-[11px] text-muted-foreground">
                    Type at least 2 characters to search users
                  </p>
                ) : loading ? (
                  <div className="flex items-center justify-center py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                ) : hasSearched && users.length === 0 ? (
                  <p className="py-3 text-center text-[11px] text-muted-foreground">
                    No matching users found
                  </p>
                ) : (
                  users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      disabled={switchingId !== null}
                      onClick={() => void handleImpersonate(u)}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition hover:bg-muted disabled:opacity-50"
                    >
                      <Avatar className="h-6 w-6 rounded-md">
                        <AvatarImage src={u.image ?? undefined} />
                        <AvatarFallback className="text-[10px]">
                          {(u.name || u.email).charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">
                          {u.name || "Unnamed"}
                        </div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {u.email}
                        </div>
                      </div>
                      {switchingId === u.id ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                      ) : u.role === "admin" ? (
                        <span className="shrink-0 rounded bg-primary/10 px-1 py-0.5 text-[9px] font-medium text-primary">
                          Admin
                        </span>
                      ) : null}
                    </button>
                  ))
                )}
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function ReturnToAdminSidebarButton() {
  const [stopping, setStopping] = useState(false);

  const handleStop = async () => {
    setStopping(true);
    try {
      const res = await fetch("/api/admin/impersonate/stop", {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Failed to return to admin account");
        setStopping(false);
        return;
      }
      clearAuthTokenCache();
      toast.success("Returned to admin account");
      window.location.assign("/dashboard/admin/users");
    } catch {
      toast.error("Network error returning to admin account");
      setStopping(false);
    }
  };

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          disabled={stopping}
          onClick={() => void handleStop()}
          className="h-9 cursor-pointer justify-between rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-medium text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
        >
          <span className="flex items-center gap-2">
            {stopping ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Undo2 className="h-3.5 w-3.5" />
            )}
            <span>Return to Admin</span>
          </span>
          <ShieldCheck className="h-3.5 w-3.5 opacity-80" />
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function AppSidebar({
  defaultOpen,
  user,
  isAdmin = false,
  impersonation,
  children,
}: {
  defaultOpen: boolean;
  user: { id: string; name: string; email: string; avatar: string };
  isAdmin?: boolean;
  impersonation?: ImpersonationProps;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isAdminMode = isAdmin && pathname.startsWith("/dashboard/admin");

  const [shortcutLabel, setShortcutLabel] = useState("Ctrl K");

  useEffect(() => {
    if (
      typeof navigator !== "undefined" &&
      /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
    ) {
      setShortcutLabel("⌘K");
    }
  }, []);

  useEffect(() => {
    // Discard any pending user-workspace commands when switching into Admin mode.
    if (isAdminMode) {
      consumePendingNotebookCommand();
      consumePendingDatasetCommand();
    }
  }, [isAdminMode]);

  const handleLogout = async () => {
    clearAuthTokenCache();
    await authClient.signOut();
    router.push("/sign-in");
  };

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <Sidebar>
        <SidebarHeader className="flex h-16 shrink-0 border-b pt-4">
          <div className="flex items-center justify-between gap-2 px-3">
            <div className="flex items-center gap-2">
              <Logo size={30} />
              <span className="text-lg font-semibold leading-none tracking-tight">
                Omnix
              </span>
            </div>
            {isAdminMode && (
              <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
                <ShieldCheck className="h-3 w-3" />
                Admin
              </span>
            )}
          </div>
        </SidebarHeader>

        <SidebarContent className="flex flex-col gap-0">
          <div className="px-3 pt-3 pb-1">
            <button
              type="button"
              onClick={openCommandPalette}
              className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/35 px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-muted/60 hover:text-foreground"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {isAdminMode ? "Jump to admin page…" : "Jump to chat or cmd…"}
                </span>
              </span>
              <kbd className="shrink-0 rounded border border-border/80 bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                {shortcutLabel}
              </kbd>
            </button>
          </div>
          {isAdminMode ? (
            <AdminSidebarContent pathname={pathname} />
          ) : (
            <UserSidebarContent />
          )}
        </SidebarContent>

        <SidebarFooter className="gap-1.5 border-t p-2">
          {impersonation?.active ? (
            <ReturnToAdminSidebarButton />
          ) : isAdmin ? (
            <AdminSwitchPopover
              isAdminMode={isAdminMode}
              currentUserId={user.id}
            />
          ) : null}
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton
                      size="lg"
                      className="flex items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-muted/50"
                    >
                      <Avatar className="h-9 w-9 rounded-lg">
                        <AvatarImage src={user.avatar} />
                        <AvatarFallback>
                          {user.name?.charAt(0) || "U"}
                        </AvatarFallback>
                      </Avatar>

                      <div className="flex min-w-0 flex-1 flex-col text-left text-sm leading-tight">
                        <span className="truncate font-medium">
                          {user.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {user.email}
                        </span>
                      </div>

                      <ChevronUp className="h-4 w-4 shrink-0 rotate-90 text-muted-foreground" />
                    </SidebarMenuButton>
                  }
                />

                <DropdownMenuContent
                  side="top"
                  className="w-64 rounded-xl border p-1 shadow-lg"
                >
                  <div className="flex items-center gap-3 px-3 py-2">
                    <Avatar className="h-9 w-9 rounded-lg">
                      <AvatarImage src={user.avatar} />
                      <AvatarFallback>
                        {user.name?.charAt(0) || "U"}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1 flex-col text-sm leading-tight">
                      <span className="block truncate font-medium">
                        {user.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </div>
                  </div>

                  <div className="my-1 h-px bg-border" />

                  <div className="flex items-center gap-1 p-1">
                    {isAdmin && !impersonation?.active && (
                      <DropdownMenuItem
                        onClick={() =>
                          router.push(
                            isAdminMode ? "/dashboard" : "/dashboard/admin",
                          )
                        }
                        className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-2 text-xs font-medium hover:bg-muted"
                      >
                        {isAdminMode ? (
                          <>
                            <User className="h-3.5 w-3.5 shrink-0 text-primary" />
                            <span className="truncate">User Dashboard</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                            <span className="truncate">Admin Dashboard</span>
                          </>
                        )}
                      </DropdownMenuItem>
                    )}

                    <DropdownMenuItem
                      onClick={handleLogout}
                      variant="destructive"
                      className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs ${
                        isAdmin && !impersonation?.active
                          ? "shrink-0 border border-destructive/20"
                          : "flex-1"
                      }`}
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
                      <span className="font-medium">Logout</span>
                    </DropdownMenuItem>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      {children}
    </SidebarProvider>
  );
}
