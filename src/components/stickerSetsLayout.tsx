"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { LayersIcon, LayoutGridIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type { StickerSet } from "@/types/telegram";
import { RenderThumbnail, StickerSetTypeBadge } from "@/components/stickerSet";
import { CreateStickerSetDialog } from "@/components/createStickerSetDialog";
import { authClient } from "@/lib/auth-client";
import { UnlinkTelegramButton } from "@/components/unlinkTelegramButton";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";

type StickerSetsData = {
  stickerSets: StickerSet[];
  firstStickers: string[];
  thumbnails: (string | null)[];
};

type StickerSetsLayoutContextValue = {
  data: StickerSetsData | null;
  expectedPackCount: number | null;
  isLoading: boolean;
  error: string | null;
  isLinked: boolean;
  showSidebar: boolean;
  refreshStickerSets: () => Promise<void>;
  isAddStickerDialogOpen: boolean;
  setIsAddStickerDialogOpen: (open: boolean) => void;
  isCreateStickerSetDialogOpen: boolean;
  setIsCreateStickerSetDialogOpen: (open: boolean) => void;
  requestDeleteStickerSet: (stickerSet: StickerSet) => void;
};

const PACK_COUNT_STORAGE_KEY = "sticker-sets:pack-count";

const StickerSetsLayoutContext = createContext<StickerSetsLayoutContextValue | null>(null);

const StickerSetsSidebarLink = ({
  href,
  isActive,
  thumbnail,
  stickerType,
  icon,
  children,
}: {
  href: string;
  isActive: boolean;
  thumbnail?: string | null;
  stickerType?: string;
  icon?: React.ReactNode;
  children: string;
}) => {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <SidebarMenuButton asChild isActive={isActive} tooltip={children}>
      <Link href={href} onClick={() => isMobile && setOpenMobile(false)}>
        {thumbnail ? (
          <RenderThumbnail
            thumbnailUrl={thumbnail}
            stickerSetTitle={children}
            className="size-4 shrink-0 rounded object-cover"
          />
        ) : icon ?? <LayersIcon aria-hidden="true" />}
        <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">{children}</span>
        {stickerType && (
          <StickerSetTypeBadge
            stickerType={stickerType}
            compact
            className="group-data-[collapsible=icon]:hidden"
          />
        )}
      </Link>
    </SidebarMenuButton>
  );
};

const CreateStickerSetSidebarButton = ({ onClick }: { onClick: () => void }) => {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <SidebarMenuButton
      type="button"
      tooltip="Create sticker set"
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        onClick();
      }}
    >
      <PlusIcon aria-hidden="true" />
      <span className="truncate group-data-[collapsible=icon]:hidden">Create sticker set</span>
    </SidebarMenuButton>
  );
};

const AddStickerSidebarButton = ({ onClick }: { onClick: () => void }) => {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <SidebarMenuSubButton asChild>
      <button
        type="button"
        onClick={() => {
          if (isMobile) setOpenMobile(false);
          onClick();
        }}
      >
        <PlusIcon aria-hidden="true" />
        <span>Add sticker</span>
      </button>
    </SidebarMenuSubButton>
  );
};

const StickerSetsPageContent = ({ children }: { children: React.ReactNode }) => {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  return (
    <div
      className={`min-w-0 flex flex-col ${
        collapsed ? "mx-auto w-full max-w-7xl flex-none" : "flex-1"
      }`}
    >
      {children}
    </div>
  );
};

export const useStickerSetsLayout = () => {
  const context = useContext(StickerSetsLayoutContext);
  if (!context) {
    throw new Error("useStickerSetsLayout must be used within the sticker sets layout.");
  }
  return context;
};

export const StickerSetsLayout = ({ children }: { children: React.ReactNode }) => {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, isPending: isSessionPending } = authClient.useSession();
  const [data, setData] = useState<StickerSetsData | null>(null);
  const [expectedPackCount, setExpectedPackCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAddStickerDialogOpen, setIsAddStickerDialogOpen] = useState(false);
  const [isCreateStickerSetDialogOpen, setIsCreateStickerSetDialogOpen] = useState(false);
  const [renamingStickerSet, setRenamingStickerSet] = useState<StickerSet | null>(null);
  const [stickerSetTitle, setStickerSetTitle] = useState("");
  const [isRenamingStickerSet, setIsRenamingStickerSet] = useState(false);
  const [deletingStickerSet, setDeletingStickerSet] = useState<StickerSet | null>(null);
  const [isDeletingStickerSet, setIsDeletingStickerSet] = useState(false);
  const telegramAccount = session?.user?.telegram;
  const isAnonymous = session?.user?.isAnonymous;
  const isLinked = Boolean(telegramAccount) && !isAnonymous;
  const showSidebar = isLinked || isSessionPending;

  const updateExpectedPackCount = useCallback((count: number | null) => {
    setExpectedPackCount(count);
    try {
      if (count === null) {
        window.localStorage.removeItem(PACK_COUNT_STORAGE_KEY);
      } else {
        window.localStorage.setItem(PACK_COUNT_STORAGE_KEY, String(count));
      }
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PACK_COUNT_STORAGE_KEY);
      if (stored !== null) {
        const parsed = Number.parseInt(stored, 10);
        if (Number.isInteger(parsed) && parsed >= 0) {
          setExpectedPackCount(parsed);
        }
      }
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }, []);

  const refreshStickerSets = useCallback(async () => {
    if (!isLinked) return;
    const response = await fetch("/api/sticker-set/get-all");
    if (!response.ok) {
      throw new Error(`Error refreshing sticker sets: ${response.statusText}`);
    }
    const result: StickerSetsData = await response.json();
    setData(result);
    updateExpectedPackCount(result.stickerSets.length);
  }, [isLinked, updateExpectedPackCount]);

  const handleRenameStickerSet = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!renamingStickerSet) return;

    setIsRenamingStickerSet(true);
    try {
      const response = await fetch("/api/sticker-set/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          setName: renamingStickerSet.name,
          title: stickerSetTitle,
        }),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          result &&
          typeof result === "object" &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : `Could not rename sticker set (${response.status}).`;
        throw new Error(message);
      }

      toast.success("Sticker set renamed.");
      setRenamingStickerSet(null);
      setStickerSetTitle("");
      try {
        await refreshStickerSets();
      } catch (refreshError) {
        console.error("Could not refresh sticker sets after renaming:", refreshError);
        toast.error("Sticker set renamed, but the sidebar could not refresh. Reload the page.");
      }
    } catch (renameError) {
      toast.error(renameError instanceof Error ? renameError.message : "Could not rename sticker set.");
    } finally {
      setIsRenamingStickerSet(false);
    }
  };

  const handleDeleteStickerSet = async () => {
    if (!deletingStickerSet) return;

    const deletedSet = deletingStickerSet;
    const isViewingDeletedSet =
      pathname === `/sticker-sets/${encodeURIComponent(deletedSet.name)}`;

    setIsDeletingStickerSet(true);
    try {
      const response = await fetch("/api/sticker-set/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setName: deletedSet.name }),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          result &&
          typeof result === "object" &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : `Could not delete sticker set (${response.status}).`;
        throw new Error(message);
      }

      toast.success("Sticker set deleted.");
      setDeletingStickerSet(null);
      if (isViewingDeletedSet) {
        router.push("/sticker-sets");
      }
      try {
        await refreshStickerSets();
      } catch (refreshError) {
        console.error("Could not refresh sticker sets after deleting:", refreshError);
        toast.error("Sticker set deleted, but the sidebar could not refresh. Reload the page.");
      }
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : "Could not delete sticker set.");
    } finally {
      setIsDeletingStickerSet(false);
    }
  };

  useEffect(() => {
    if (isSessionPending) return;
    if (!isLinked) {
      setData(null);
      setError(null);
      setIsLoading(false);
      updateExpectedPackCount(null);
      return;
    }

    let cancelled = false;
    let allLoaded = false;

    const fetchPackCount = async () => {
      try {
        const response = await fetch("/api/sticker-set/get-count");
        if (!response.ok) return;
        const result: unknown = await response.json();
        if (
          !cancelled &&
          !allLoaded &&
          result &&
          typeof result === "object" &&
          "count" in result &&
          typeof result.count === "number" &&
          Number.isInteger(result.count) &&
          result.count >= 0
        ) {
          updateExpectedPackCount(result.count);
        }
      } catch {
        // Non-critical; full fetch below will populate counts.
      }
    };

    const fetchStickerSets = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/sticker-set/get-all");
        if (!response.ok) {
          throw new Error(`Error fetching sticker sets: ${response.statusText}`);
        }
        const result: StickerSetsData = await response.json();
        if (!cancelled) {
          allLoaded = true;
          setData(result);
          updateExpectedPackCount(result.stickerSets.length);
        }
      } catch (fetchError) {
        if (!cancelled) {
          setError(`Error fetching sticker sets: ${fetchError}`);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void fetchPackCount();
    void fetchStickerSets();
    return () => {
      cancelled = true;
    };
  }, [isLinked, isSessionPending, telegramAccount, isAnonymous, updateExpectedPackCount]);

  const setPath = pathname.split("/")[2];
  const currentSet = data?.stickerSets.find(
    (stickerSet) => encodeURIComponent(stickerSet.name) === setPath,
  );
  const contextValue = {
    data,
    expectedPackCount,
    isLoading: isSessionPending || isLoading,
    error,
    isLinked,
    showSidebar,
    refreshStickerSets,
    isAddStickerDialogOpen,
    setIsAddStickerDialogOpen,
    isCreateStickerSetDialogOpen,
    setIsCreateStickerSetDialogOpen,
    requestDeleteStickerSet: setDeletingStickerSet,
  };

  return (
    <StickerSetsLayoutContext.Provider value={contextValue}>
      {showSidebar ? (
        <SidebarProvider
          className="min-h-svh w-full"
          style={{ "--sidebar-width": "18rem" } as React.CSSProperties}
        >
          <Sidebar collapsible="icon">
            <SidebarHeader className="pt-5">
              <div className="flex items-center gap-2">
                <Link
                  href="/sticker-sets"
                  className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1 font-semibold group-data-[collapsible=icon]:hidden"
                >
                  <LayersIcon className="size-5" aria-hidden="true" />
                  <span className="whitespace-nowrap">Sticker sets</span>
                </Link>
                <SidebarTrigger className="ml-auto hidden md:flex group-data-[collapsible=icon]:mx-auto" />
              </div>
            </SidebarHeader>
            <SidebarContent>
              {isSessionPending ? (
                <SidebarGroup>
                  <SidebarGroupLabel>Your packs</SidebarGroupLabel>
                  <SidebarMenu>
                    {expectedPackCount !== null && expectedPackCount > 0 ? (
                      Array.from({ length: expectedPackCount }).map((_, item) => (
                        <SidebarMenuItem key={item}>
                          <SidebarMenuButton disabled>
                            <Skeleton className="size-4 rounded-full" />
                            <Skeleton className="h-4 w-24" />
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))
                    ) : (
                      <SidebarMenuItem>
                        <SidebarMenuButton disabled>
                          <span>Loading packs…</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )}
                  </SidebarMenu>
                </SidebarGroup>
              ) : (
                <>
                  <SidebarGroup>
                    <SidebarMenu>
                      <SidebarMenuItem>
                        <StickerSetsSidebarLink
                          href="/sticker-sets"
                          isActive={pathname === "/sticker-sets"}
                          icon={<LayoutGridIcon aria-hidden="true" />}
                        >
                          All packs
                        </StickerSetsSidebarLink>
                      </SidebarMenuItem>
                      <SidebarMenuItem>
                        <CreateStickerSetSidebarButton
                          onClick={() => setIsCreateStickerSetDialogOpen(true)}
                        />
                      </SidebarMenuItem>
                    </SidebarMenu>
                  </SidebarGroup>
                  <SidebarGroup>
                    <SidebarGroupLabel>Your packs</SidebarGroupLabel>
                    <SidebarMenu>
                      {data?.stickerSets.map((stickerSet, index) => {
                        const href = `/sticker-sets/${encodeURIComponent(stickerSet.name)}`;
                        return (
                          <SidebarMenuItem key={stickerSet.name}>
                            <div className="flex items-center gap-1">
                              <div className="min-w-0 flex-1">
                                <StickerSetsSidebarLink
                                  href={href}
                                  isActive={pathname === href}
                                  thumbnail={data.thumbnails[index]}
                                  stickerType={stickerSet.sticker_type}
                                >
                                  {stickerSet.title}
                                </StickerSetsSidebarLink>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="shrink-0 group-data-[collapsible=icon]:hidden"
                                aria-label={`Rename ${stickerSet.title}`}
                                title={`Rename ${stickerSet.title}`}
                                onClick={() => {
                                  setRenamingStickerSet(stickerSet);
                                  setStickerSetTitle(stickerSet.title);
                                }}
                              >
                                <PencilIcon aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="shrink-0 text-muted-foreground hover:text-destructive group-data-[collapsible=icon]:hidden"
                                aria-label={`Delete ${stickerSet.title}`}
                                title={`Delete ${stickerSet.title}`}
                                onClick={() => setDeletingStickerSet(stickerSet)}
                              >
                                <Trash2Icon aria-hidden="true" />
                              </Button>
                            </div>
                            {currentSet?.name === stickerSet.name && (
                              <>
                                <SidebarMenuSub>
                                  <SidebarMenuSubItem>
                                    <AddStickerSidebarButton
                                      onClick={() => setIsAddStickerDialogOpen(true)}
                                    />
                                  </SidebarMenuSubItem>
                                </SidebarMenuSub>
                                <SidebarMenuButton
                                  className="hidden group-data-[collapsible=icon]:flex"
                                  tooltip="Add sticker"
                                  onClick={() => setIsAddStickerDialogOpen(true)}
                                >
                                  <PlusIcon aria-hidden="true" />
                                  <span className="sr-only">Add sticker</span>
                                </SidebarMenuButton>
                              </>
                            )}
                          </SidebarMenuItem>
                        );
                      })}
                      {isLoading && !data && (
                        expectedPackCount !== null && expectedPackCount > 0 ? (
                          Array.from({ length: expectedPackCount }).map((_, item) => (
                            <SidebarMenuItem key={item}>
                              <SidebarMenuButton disabled>
                                <Skeleton className="size-4 rounded-full" />
                                <Skeleton className="h-4 w-24" />
                              </SidebarMenuButton>
                            </SidebarMenuItem>
                          ))
                        ) : (
                          <SidebarMenuItem>
                            <SidebarMenuButton disabled>
                              <span>Loading packs…</span>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        )
                      )}
                      {!isLoading && !error && !data?.stickerSets.length && (
                        <SidebarMenuItem>
                          <span className="px-2 py-1.5 text-sm text-muted-foreground">
                            No packs found
                          </span>
                        </SidebarMenuItem>
                      )}
                      {error && (
                        <SidebarMenuItem>
                          <span className="px-2 py-1.5 text-sm text-destructive">
                            Could not load packs
                          </span>
                        </SidebarMenuItem>
                      )}
                    </SidebarMenu>
                  </SidebarGroup>
                </>
              )}
            </SidebarContent>
            {isLinked && (
              <SidebarFooter className="border-t border-sidebar-border">
                <div className="[&>button]:w-full">
                  <UnlinkTelegramButton />
                </div>
              </SidebarFooter>
            )}
          </Sidebar>
          <StickerSetsPageContent>{children}</StickerSetsPageContent>
        </SidebarProvider>
      ) : (
        children
      )}
      <Dialog
        open={Boolean(renamingStickerSet)}
        onOpenChange={(open) => {
          if (!open && !isRenamingStickerSet) {
            setRenamingStickerSet(null);
            setStickerSetTitle("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename sticker set</DialogTitle>
            <DialogDescription>
              Choose a new title for {renamingStickerSet?.title}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRenameStickerSet} className="space-y-4">
            <Input
              autoFocus
              value={stickerSetTitle}
              onChange={(event) => setStickerSetTitle(event.target.value)}
              placeholder="Sticker set title"
              aria-label="Sticker set title"
              disabled={isRenamingStickerSet}
              required
            />
            <DialogFooter>
              <Button type="submit" disabled={isRenamingStickerSet}>
                {isRenamingStickerSet ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={Boolean(deletingStickerSet)}
        onOpenChange={(open) => {
          if (!open && !isDeletingStickerSet) {
            setDeletingStickerSet(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete sticker set?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes “{deletingStickerSet?.title}” and all of its stickers from Telegram. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingStickerSet}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeletingStickerSet}
              onClick={() => void handleDeleteStickerSet()}
            >
              {isDeletingStickerSet ? "Deleting…" : "Delete sticker set"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <CreateStickerSetDialog
        open={isCreateStickerSetDialogOpen}
        onOpenChange={setIsCreateStickerSetDialogOpen}
        onCreated={refreshStickerSets}
      />
    </StickerSetsLayoutContext.Provider>
  );
};
