"use client";

import {
  ArrowRight,
  Database,
  FileCode2,
  Globe2,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import { listGalleryNotebooks, type PublicGalleryItem } from "@/lib/api";

const CURATED_TEMPLATES = [
  {
    id: "titanic",
    title: "Titanic Survival Classification",
    problemType: "classification",
    dataset: "titanic.csv",
    rows: 891,
    columns: 12,
    description:
      "End-to-end imputation, one-hot encoding, train/test split, Random Forest baseline, and ROC-AUC evaluation.",
  },
  {
    id: "housing",
    title: "Housing Prices Regression",
    problemType: "regression",
    dataset: "housing.csv",
    rows: 545,
    columns: 13,
    description:
      "Leakage-free numeric preprocessing, feature scaling, regressor comparison, RMSE/R² metrics, and residual plot.",
  },
  {
    id: "churn",
    title: "Customer Churn Prediction",
    problemType: "classification",
    dataset: "customer_churn.csv",
    rows: 1000,
    columns: 11,
    description:
      "Class-imbalance diagnostics, stratified splitting, confusion matrix, and exportable scikit-learn pipeline.",
  },
];

export function GalleryView() {
  const [items, setItems] = useState<PublicGalleryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    listGalleryNotebooks(24)
      .then((data) => {
        if (!cancelled) setItems(data);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
            <Globe2 className="h-3.5 w-3.5 text-primary" />
            Public Notebook Gallery
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Explore ML Notebooks Built with Omnix
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            Browse publicly shared, read-only notebooks created by the community
            or launch a starter pipeline in your own workspace in one click.
          </p>
        </div>
        <Button
          size="sm"
          className="shrink-0 gap-1.5"
          nativeButton={false}
          render={<Link href="/dashboard" />}
        >
          <Sparkles className="h-4 w-4" />
          Open Workspace
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <LoadingSpinner size="sm" text="Loading shared notebooks..." />
        </div>
      ) : items.length > 0 ? (
        <section aria-labelledby="community-heading" className="mb-14">
          <h2 id="community-heading" className="mb-4 text-lg font-semibold">
            Community Shared Notebooks
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <Link
                key={item.notebook_id}
                href={`/share/${encodeURIComponent(item.share_token)}`}
                className="group flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs transition-colors hover:border-primary/50"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      <FileCode2 className="h-3 w-3" />v{item.version}
                    </span>
                    {item.problem_type && (
                      <span className="rounded bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground">
                        {item.problem_type.replace(/_/g, " ")}
                      </span>
                    )}
                  </div>
                  <h3 className="line-clamp-1 font-semibold group-hover:text-primary">
                    {item.project_name || item.project_slug}
                  </h3>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Database className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {item.dataset_file_name || "Dataset"}
                    </span>
                    {item.rows && item.columns ? (
                      <span className="shrink-0 font-mono">
                        ({item.rows}×{item.columns})
                      </span>
                    ) : null}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span>{new Date(item.created_at).toLocaleDateString()}</span>
                  <span className="inline-flex items-center gap-1 font-medium text-foreground group-hover:text-primary">
                    View
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <section
          aria-labelledby="community-empty-heading"
          className="mb-12 rounded-xl border border-dashed bg-muted/20 p-6 text-center"
        >
          <h2 id="community-empty-heading" className="text-base font-semibold">
            No public community notebooks yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Open any generated notebook in your workspace and click{" "}
            <strong className="text-foreground">Share</strong> to publish a
            read-only link here.
          </p>
        </section>
      )}

      <section aria-labelledby="templates-heading">
        <h2 id="templates-heading" className="mb-4 text-lg font-semibold">
          Starter Sample Pipelines
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CURATED_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                    {tpl.problemType}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {tpl.rows}×{tpl.columns}
                  </span>
                </div>
                <h3 className="font-semibold">{tpl.title}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {tpl.description}
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs">
                <span className="font-mono text-muted-foreground">
                  {tpl.dataset}
                </span>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  Try it
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
