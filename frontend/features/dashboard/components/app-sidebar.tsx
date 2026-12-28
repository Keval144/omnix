"use client";

import {
  Check,
  ChevronUp,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquare,
  Pencil,
  Search,
  Trash2,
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

export function AppSidebar({
  defaultOpen,
  user,
  children,
}: {
  defaultOpen: boolean;
  user: { name: string; email: string; avatar: string };
  children: React.ReactNode;
}) {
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

  const handleLogout = async () => {
    clearAuthTokenCache();
    await authClient.signOut();
    router.push("/sign-in");
  };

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
    <SidebarProvider defaultOpen={defaultOpen}>
      <Sidebar>
        <SidebarHeader className="flex h-16 shrink-0 border-b pt-4">
          <div className="flex items-center gap-2 pl-3">
            <Logo size={30} />
            <span className="text-lg font-semibold leading-none tracking-tight">
              Omnix
            </span>
          </div>
        </SidebarHeader>
        <SidebarContent className="flex flex-col gap-0">
          {/* Static Top Links */}
          <div className="border-b p-2 pl-4">
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    isActive={pathname === item.url && !currentProjectId}
                  >
                    <Link
                      href={item.url}
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </div>

          {/* New Chat Button */}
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
              <span className="text-xs font-medium text-muted-foreground px-2 py-1 uppercase tracking-wider">
                Recent Chats
              </span>

              {isLoading ? (
                <div className="flex items-center justify-center p-4">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : filteredProjects.length === 0 ? (
                <div className="px-2 py-4 text-sm text-muted-foreground text-center">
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
                        <SidebarMenuItem
                          key={project.project_id}
                          className="mb-1"
                        >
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
                            className="flex min-w-0 w-full items-center gap-2"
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
        </SidebarContent>
        <SidebarFooter className="p-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton
                      size="lg"
                      className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-muted/50 transition"
                    >
                      <Avatar className="h-9 w-9 rounded-lg">
                        <AvatarImage src={user.avatar} />
                        <AvatarFallback>
                          {user.name?.charAt(0) || "U"}
                        </AvatarFallback>
                      </Avatar>

                      <div className="flex flex-col text-left text-sm leading-tight flex-1 min-w-0">
                        <span className="truncate font-medium">
                          {user.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {user.email}
                        </span>
                      </div>

                      <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0 rotate-90" />
                    </SidebarMenuButton>
                  }
                />

                <DropdownMenuContent
                  side="top"
                  className="w-60 rounded-xl border shadow-lg p-1"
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

                  <div className="h-px bg-border my-1" />

                  <DropdownMenuItem
                    onClick={handleLogout}
                    variant="destructive"
                    className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer"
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
      {children}
    </SidebarProvider>
  );
}
