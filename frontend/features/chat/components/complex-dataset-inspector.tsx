"use client";

import {
  AlertTriangle,
  AudioLines,
  Brain,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Search,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/shadcn-ui/button";
import { Input } from "@/components/shadcn-ui/input";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import {
  type DatasetAssetItem,
  type DatasetAssetsResponse,
  type DatasetSummaryResponse,
  fetchDatasetMediaPreviewBlob,
  getDatasetAssets,
} from "@/lib/api";

function Badge({
  children,
  variant = "secondary",
  className = "",
}: {
  children: React.ReactNode;
  variant?: "secondary" | "outline";
  className?: string;
}) {
  const base =
    variant === "outline"
      ? "border border-border bg-transparent text-foreground"
      : "bg-secondary text-secondary-foreground";
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${base} ${className}`}
    >
      {children}
    </span>
  );
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec?: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return "—";
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${s}s`;
}

function MediaAssetCard({
  projectId,
  asset,
}: {
  projectId: string;
  asset: DatasetAssetItem;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const canInlinePreview =
    (asset.modality === "image" || asset.modality === "audio") &&
    asset.size_bytes <= 8 * 1024 * 1024;

  const handleLoadPreview = async () => {
    if (previewUrl || loadingPreview) return;
    setLoadingPreview(true);
    try {
      const blob = await fetchDatasetMediaPreviewBlob(projectId, asset.path);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      // ignore failed previews silently
    } finally {
      setLoadingPreview(false);
    }
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
      {asset.modality === "image" && (
        <div className="relative flex h-28 items-center justify-center bg-muted/40">
          {previewUrl ? (
            // biome-ignore lint/performance/noImgElement: authenticated blob preview URL
            <img
              src={previewUrl}
              alt={asset.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 cursor-pointer gap-1 text-[11px]"
              disabled={!canInlinePreview || loadingPreview}
              onClick={() => void handleLoadPreview()}
            >
              {loadingPreview ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <ImageIcon className="h-3 w-3" />
              )}
              {canInlinePreview ? "Preview" : "Too large"}
            </Button>
          )}
        </div>
      )}

      {asset.modality === "audio" && previewUrl && (
        <div className="border-b border-border bg-muted/20 px-2.5 py-2">
          {/* biome-ignore lint/a11y/useMediaCaption: raw user-uploaded audio dataset clip */}
          <audio src={previewUrl} controls className="h-8 w-full" />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <p
          className="truncate text-xs font-medium text-foreground"
          title={asset.path}
        >
          {asset.name}
        </p>
        <div className="flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
          {asset.label && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              {asset.label}
            </Badge>
          )}
          {asset.width && asset.height && (
            <span className="font-mono">
              {asset.width}×{asset.height}
            </span>
          )}
          {asset.duration_s != null && (
            <span className="font-mono">
              {formatDuration(asset.duration_s)}
            </span>
          )}
          {asset.sample_rate != null && (
            <span className="font-mono">{asset.sample_rate} Hz</span>
          )}
          {asset.fps != null && (
            <span className="font-mono">{asset.fps} fps</span>
          )}
          {asset.codec && (
            <span className="font-mono uppercase">{asset.codec}</span>
          )}
          <span>{formatBytes(asset.size_bytes)}</span>
        </div>

        {asset.flags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {asset.flags.map((fl) => (
              <span
                key={fl}
                className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400"
              >
                {fl.replace(/_/g, " ")}
              </span>
            ))}
          </div>
        )}

        {asset.modality === "audio" && !previewUrl && canInlinePreview && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1 h-6 w-fit cursor-pointer gap-1 px-2 text-[10px]"
            disabled={loadingPreview}
            onClick={() => void handleLoadPreview()}
          >
            {loadingPreview ? (
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
            ) : (
              <AudioLines className="h-2.5 w-2.5" />
            )}
            Load Audio
          </Button>
        )}
      </div>
    </div>
  );
}

const MODALITY_META: Record<
  string,
  { label: string; icon: typeof ImageIcon; accent: string }
> = {
  array: {
    label: "Array / Neural Network",
    icon: Brain,
    accent: "text-violet-500",
  },
  image: {
    label: "Computer Vision / Images",
    icon: ImageIcon,
    accent: "text-sky-500",
  },
  audio: {
    label: "Audio / Speech",
    icon: AudioLines,
    accent: "text-emerald-500",
  },
  video: { label: "Video / Temporal", icon: Film, accent: "text-amber-500" },
  archive: {
    label: "Archive Bundle",
    icon: FileArchive,
    accent: "text-primary",
  },
};

export function ComplexDatasetInspector({
  projectId,
  dataset,
  onAskChat,
  onDownload,
}: {
  projectId: string;
  dataset: DatasetSummaryResponse;
  onAskChat: (prompt: string, autoSend?: boolean) => void;
  onDownload?: () => void;
}) {
  const modality = dataset.modality || dataset.summary?.modality || "archive";
  const summary = dataset.summary;
  const meta = MODALITY_META[modality] || MODALITY_META.archive;
  const ModalityIcon = meta.icon;

  const [assetsData, setAssetsData] = useState<DatasetAssetsResponse | null>(
    null,
  );
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [selectedFlag, setSelectedFlag] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    setLoadingAssets(true);
    void getDatasetAssets(projectId, {
      page,
      pageSize: 24,
      label: selectedLabel,
      flag: selectedFlag,
      search: search.trim() || null,
    })
      .then((res) => {
        if (active) setAssetsData(res);
      })
      .catch(() => {
        if (active) setAssetsData(null);
      })
      .finally(() => {
        if (active) setLoadingAssets(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, page, selectedLabel, selectedFlag, search]);

  const classEntries = useMemo(
    () =>
      Object.entries(summary?.class_distribution || assetsData?.labels || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12),
    [summary?.class_distribution, assetsData?.labels],
  );
  const maxClassCount = Math.max(1, ...classEntries.map(([, c]) => c));

  const quickPrompt = useMemo(() => {
    if (modality === "image") {
      return `Design a PyTorch / timm transfer-learning pipeline for ${dataset.file_name} with augmentation, Grad-CAM, and class-imbalance handling.`;
    }
    if (modality === "audio") {
      return `Build a torchaudio / pretrained audio pipeline (Whisper or AST/Wav2Vec2) for ${dataset.file_name}, addressing sample-rate normalization and SpecAugment.`;
    }
    if (modality === "video") {
      return `Plan a VideoMAE / TimeSformer sparse frame-sampling training pipeline for ${dataset.file_name} with VFR handling and GPU tips.`;
    }
    return `Recommend the best model architecture (Neural Network vs GBDT) and PyTorch training plan for ${dataset.file_name}.`;
  }, [modality, dataset.file_name]);

  return (
    <ScrollArea className="flex-1">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 sm:p-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
              <ModalityIcon className={`h-5 w-5 ${meta.accent}`} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-sm font-semibold text-foreground">
                  {dataset.file_name}
                </h2>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] uppercase"
                >
                  {meta.label}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {formatBytes(dataset.file_size)}
                {dataset.asset_count != null
                  ? ` · ${dataset.asset_count.toLocaleString()} assets`
                  : ""}
                {summary?.total_duration_s
                  ? ` · ${formatDuration(summary.total_duration_s)} total`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="h-8 cursor-pointer gap-1.5 text-xs"
              onClick={() => onAskChat(quickPrompt, true)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask AI Pipeline
            </Button>
            {onDownload && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                onClick={onDownload}
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            )}
          </div>
        </div>

        {/* Warnings */}
        {summary?.warnings && summary.warnings.length > 0 && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Quality & Preprocessing Checks
            </p>
            <ul className="space-y-1 text-xs text-amber-800/90 dark:text-amber-200/90">
              {summary.warnings.map((w) => (
                <li key={w}>• {w}</li>
              ))}
            </ul>
          </div>
        )}

        {/* NN vs GBDT Advisor */}
        {summary?.advisor && (
          <div className="rounded-xl border border-primary/25 bg-primary/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Brain className="h-4 w-4 text-primary" />
                Model Advisor:{" "}
                <span className="font-mono uppercase text-primary">
                  {summary.advisor.recommendation === "neural_network"
                    ? "Neural Network Recommended"
                    : "Benchmark GBDT First"}
                </span>
              </p>
              <Badge variant="secondary" className="text-[10px]">
                {summary.advisor.confidence} confidence
              </Badge>
            </div>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {summary.advisor.reasons.map((r) => (
                <li key={r}>• {r}</li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {summary.advisor.suggested_models.map((m) => (
                <Badge key={m} variant="outline" className="text-[10px]">
                  {m}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* Key Metric Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">Assets / Rows</p>
            <p className="mt-1 font-mono text-lg font-semibold text-foreground">
              {(dataset.asset_count ?? summary?.rows ?? 0).toLocaleString()}
            </p>
          </div>
          {summary?.estimated_vram_mb != null && (
            <div className="rounded-lg border border-border bg-card p-3">
              <p className="text-[11px] text-muted-foreground">
                Est. Float32 VRAM
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                {summary.estimated_vram_mb} MB
              </p>
            </div>
          )}
          {modality === "image" && (
            <>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">Corrupt</p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {summary?.corrupt_count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">Duplicates</p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {summary?.duplicate_count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">Avg Size</p>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                  {summary?.resolution_stats?.avg_width ?? "—"}×
                  {summary?.resolution_stats?.avg_height ?? "—"}
                </p>
              </div>
            </>
          )}
          {modality === "audio" && (
            <>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">
                  Total Duration
                </p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {formatDuration(summary?.total_duration_s)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">Clipping</p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {summary?.clipping_count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">
                  Mostly Silent
                </p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {summary?.silent_count ?? 0}
                </p>
              </div>
            </>
          )}
          {modality === "video" && (
            <>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">Avg FPS</p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {summary?.avg_fps ?? "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">VFR Clips</p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {summary?.vfr_count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-[11px] text-muted-foreground">No Audio</p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground">
                  {summary?.no_audio_count ?? 0}
                </p>
              </div>
            </>
          )}
        </div>

        {/* Array Tensor Table */}
        {summary?.arrays && summary.arrays.length > 0 && (
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Layers className="h-3.5 w-3.5 text-primary" />
              Tensor / Array Summary
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-[11px] text-muted-foreground">
                  <tr>
                    <th className="py-1.5 pr-3">Name</th>
                    <th className="py-1.5 pr-3">Shape</th>
                    <th className="py-1.5 pr-3">Dtype</th>
                    <th className="py-1.5 pr-3">NaN / Inf</th>
                    <th className="py-1.5 pr-3">Mean / Std</th>
                    <th className="py-1.5">Est. VRAM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono">
                  {summary.arrays.map((arr) => (
                    <tr key={arr.name}>
                      <td className="py-1.5 pr-3 font-sans font-medium">
                        {arr.name}
                      </td>
                      <td className="py-1.5 pr-3">[{arr.shape.join(", ")}]</td>
                      <td className="py-1.5 pr-3">{arr.dtype}</td>
                      <td className="py-1.5 pr-3">
                        {arr.nan_count} / {arr.inf_count}
                      </td>
                      <td className="py-1.5 pr-3">
                        {arr.mean ?? "—"} / {arr.std ?? "—"}
                      </td>
                      <td className="py-1.5">{arr.estimated_vram_mb} MB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Class Distribution */}
        {classEntries.length > 0 && (
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-3 text-xs font-semibold text-foreground">
              Class / Label Distribution
            </h3>
            <div className="space-y-2">
              {classEntries.map(([label, count]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setSelectedLabel((prev) => (prev === label ? null : label));
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 text-left text-xs"
                >
                  <span className="w-28 truncate font-medium text-foreground">
                    {label}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={`h-full rounded-full ${
                        selectedLabel === label ? "bg-primary" : "bg-primary/60"
                      }`}
                      style={{ width: `${(count / maxClassCount) * 100}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono tabular-nums text-muted-foreground">
                    {count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Asset Browser */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-foreground">
              Asset Manifest ({assetsData?.filtered_assets ?? 0})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                  placeholder="Filter by filename..."
                  className="h-8 w-44 pl-7 text-xs"
                />
              </div>
              {["corrupt", "duplicate", "clipping", "mostly_silent", "vfr"].map(
                (flagName) => (
                  <button
                    key={flagName}
                    type="button"
                    onClick={() => {
                      setPage(1);
                      setSelectedFlag((prev) =>
                        prev === flagName ? null : flagName,
                      );
                    }}
                    className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      selectedFlag === flagName
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {flagName.replace(/_/g, " ")}
                  </button>
                ),
              )}
              {selectedLabel && (
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setSelectedLabel(null);
                  }}
                  className="cursor-pointer rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                >
                  label: {selectedLabel} ×
                </button>
              )}
            </div>
          </div>

          {loadingAssets ? (
            <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading assets...
            </div>
          ) : assetsData && assetsData.assets.length > 0 ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {assetsData.assets.map((asset) => (
                  <MediaAssetCard
                    key={asset.asset_id}
                    projectId={projectId}
                    asset={asset}
                  />
                ))}
              </div>
              {assetsData.total_pages > 1 && (
                <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Page {assetsData.page} of {assetsData.total_pages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 cursor-pointer px-2"
                      disabled={assetsData.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 cursor-pointer px-2"
                      disabled={assetsData.page >= assetsData.total_pages}
                      onClick={() =>
                        setPage((p) => Math.min(assetsData.total_pages, p + 1))
                      }
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No assets matched the current filter.
            </p>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}
