"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect } from "react";
import { Button } from "@/components/shadcn-ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shadcn-ui/tooltip";
import { cn } from "@/lib/utils";

interface ThemeSwitchProps {
  className?: string;
  tooltipSide?: "top" | "right" | "bottom" | "left";
  tooltipAlign?: "start" | "center" | "end";
  variant?:
    | "outline"
    | "link"
    | "default"
    | "destructive"
    | "secondary"
    | "ghost"
    | null
    | undefined;
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    target.isContentEditable ||
    tag === "input" ||
    tag === "textarea" ||
    tag === "select"
  );
}

export function ThemeSwitch({
  className,
  tooltipSide = "bottom",
  tooltipAlign = "center",
  variant = "outline",
}: ThemeSwitchProps) {
  const { resolvedTheme, setTheme } = useTheme();

  const toggleTheme = () => {
    setTheme(resolvedTheme === "light" ? "dark" : "light");
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey)
        return;
      if (event.key?.toLowerCase() !== "d") return;
      if (isTypingTarget(event.target)) return;

      event.preventDefault();
      setTheme(resolvedTheme === "light" ? "dark" : "light");
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resolvedTheme, setTheme]);

  return (
    <TooltipProvider delay={200}>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant={variant}
              size="icon"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className={cn("relative cursor-pointer rounded-full", className)}
            />
          }
        >
          <Sun
            className={cn(
              "h-[1.2rem] w-[1.2rem] transition-all",
              "scale-100 rotate-0",
              "dark:scale-0 dark:-rotate-90",
            )}
          />

          <Moon
            className={cn(
              "absolute h-[1.2rem] w-[1.2rem] transition-all",
              "scale-0 rotate-90",
              "dark:scale-100 dark:rotate-0",
            )}
          />

          <span className="sr-only">Toggle theme</span>
        </TooltipTrigger>
        <TooltipContent
          side={tooltipSide}
          align={tooltipAlign}
          sideOffset={8}
          className="gap-2"
        >
          Toggle theme
          <kbd
            data-slot="kbd"
            className="rounded-sm border border-background/25 bg-background/10 px-1 font-mono text-[10px] leading-4"
          >
            D
          </kbd>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
