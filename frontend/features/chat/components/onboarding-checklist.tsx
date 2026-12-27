"use client";

import { CheckCircle2, Circle } from "lucide-react";

export function OnboardingChecklist({
  hasDataset,
  hasMessages,
  hasNotebook,
  hasPublicShare,
  onSelectStep,
}: {
  hasDataset: boolean;
  hasMessages: boolean;
  hasNotebook: boolean;
  hasPublicShare: boolean;
  onSelectStep: (step: "dataset" | "chat" | "notebook") => void;
}) {
  const steps = [
    {
      id: "dataset" as const,
      label: "Upload / Pick Sample",
      done: hasDataset,
    },
    {
      id: "chat" as const,
      label: "Ask AI About Data",
      done: hasMessages,
    },
    {
      id: "notebook" as const,
      label: "Generate Notebook",
      done: hasNotebook,
    },
    {
      id: "notebook" as const,
      label: "Share Link",
      done: hasPublicShare,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  if (completedCount === steps.length) return null;

  return (
    <nav
      aria-label="Project setup checklist"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b bg-muted/20 px-4 py-2 text-[11px]"
    >
      <span className="font-medium text-muted-foreground">
        Setup {completedCount}/{steps.length}:
      </span>
      {steps.map((step) => (
        <button
          key={step.label}
          type="button"
          onClick={() => onSelectStep(step.id)}
          className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-muted ${
            step.done
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {step.done ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Circle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className={step.done ? "line-through opacity-80" : ""}>
            {step.label}
          </span>
        </button>
      ))}
    </nav>
  );
}
