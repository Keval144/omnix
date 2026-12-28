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
  Search,
  ShieldCheck,
  Trash2,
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
              >
                <Link
                  href={item.url}
                  className="flex cursor-pointer items-center gap-2"
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.title}</span>
                </Link>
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
                    >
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
                        className="flex w-full min-w-0 items-center gap-2"
                      >
                        <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{itemName}</span>
                      </Link>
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
              <SidebarMenuButton isActive={isActive}>
                <Link
                  href={item.url}
                  className="flex w-full cursor-pointer items-center gap-2"
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </div>
  );
}

export function AppSidebar({
  defaultOpen,
  user,
  isAdmin = false,
  children,
}: {
  defaultOpen: boolean;
  user: { name: string; email: string; avatar: string };
  isAdmin?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isAdminMode = isAdmin && pathname.startsWith("/dashboard/admin");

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
          {isAdminMode ? (
            <AdminSidebarContent pathname={pathname} />
          ) : (
            <UserSidebarContent />
          )}
        </SidebarContent>

        <SidebarFooter className="gap-1.5 border-t p-2">
          {isAdmin && (
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  className="h-9 justify-between rounded-lg border border-border/70 bg-muted/40 px-3 text-xs font-medium hover:bg-muted"
                  render={
                    <Link
                      href={isAdminMode ? "/dashboard" : "/dashboard/admin"}
                      className="flex w-full items-center justify-between gap-2"
                    />
                  }
                >
                  <span className="flex items-center gap-2">
                    {isAdminMode ? (
                      <User className="h-3.5 w-3.5 text-primary" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                    )}
                    <span>
                      {isAdminMode ? "Switch to User" : "Switch to Admin"}
                    </span>
                  </span>
                  <ArrowLeftRight className="h-3.5 w-3.5 text-muted-foreground" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          )}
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
                  className="w-60 rounded-xl border p-1 shadow-lg"
                >
                  <div className="flex items-center gap-3 px-3 py-2">
                    <Avatar className="h-9 w-9 rounded-lg">
                      <AvatarImage src={user.avatar} />
                      <AvatarFallback>
                        {user.name?.charAt(0) || "U"}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex flex-col text-sm leading-tight">
                      <span className="font-medium">{user.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </div>
                  </div>

                  <div className="my-1 h-px bg-border" />

                  <DropdownMenuItem
                    onClick={handleLogout}
                    variant="destructive"
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2"
                  >
                    <LogOut className="h-4 w-4" />
                    <span className="font-medium">Logout</span>
                  </DropdownMenuItem>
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
