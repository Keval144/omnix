"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const CommandPaletteDialog = dynamic(
  () =>
    import("./command-palette-dialog").then((mod) => mod.CommandPaletteDialog),
  { ssr: false },
);

export function CommandPalette({ isAdmin = false }: { isAdmin?: boolean }) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key?.toLowerCase() === "k") {
        // Don't hijack if user explicitly wants to focus a chat textarea
        const target = e.target as HTMLElement | null;
        if (target?.dataset.chatCmdk === "true") return;
        e.preventDefault();
        setHasOpened(true);
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!hasOpened) return null;

  return (
    <CommandPaletteDialog
      open={open}
      onOpenChange={setOpen}
      isAdmin={isAdmin}
    />
  );
}
