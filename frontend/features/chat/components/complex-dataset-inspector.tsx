"use client";

import {
  AlertTriangle,
  AudioLines,
  Brain,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileArchive,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  Search,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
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

type PreviewModalState = {
  title: string;
  subtitle?: string;
  kind: "image" | "video" | "audio" | "text";
  url?: string;
  text?: string;
  loading?: boolean;
  error?: string;
};

function MediaAssetCard({
  projectId,
  asset,
  preloadedUrl,
  onLoadedUrl,
  onOpenPreview,
}: {
  projectId: string;
  asset: DatasetAssetItem;
  preloadedUrl?: string | null;
  onLoadedUrl?: (path: string, url: string) => void;
  onOpenPreview: (asset: DatasetAssetItem, existingUrl?: string | null) => void;
}) {
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const previewUrl = preloadedUrl ?? localUrl;
  const canInlinePreview =
    (asset.modality === "image" ||
      asset.modality === "audio" ||
      asset.modality === "video") &&
    asset.size_bytes <= 8 * 1024 * 1024;

  const handleLoadPreview = async () => {
    if (previewUrl || loadingPreview) return;
    setLoadingPreview(true);
    try {
      const blob = await fetchDatasetMediaPreviewBlob(projectId, asset.path);
      const url = URL.createObjectURL(blob);
      if (onLoadedUrl) onLoadedUrl(asset.path, url);
      else setLocalUrl(url);
    } catch {
      // ignore failed previews silently
    } finally {
      setLoadingPreview(false);
    }
  };

  useEffect(() => {
    return () => {
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [localUrl]);

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-card">
      {asset.modality === "image" && (
        <div className="relative flex h-28 items-center justify-center bg-muted/40">
          {previewUrl ? (
            <button
              type="button"
              onClick={() => onOpenPreview(asset, previewUrl)}
              className="group relative h-full w-full cursor-pointer overflow-hidden"
              title="Open full preview"
            >
              {/* biome-ignore lint/performance/noImgElement: authenticated blob preview URL */}
              <img
                src={previewUrl}
                alt={asset.name}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
              />
            </button>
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

      {asset.modality === "video" && previewUrl && (
        <div className="border-b border-border bg-black">
          {/* biome-ignore lint/a11y/useMediaCaption: raw user-uploaded video dataset clip */}
          <video src={previewUrl} controls className="h-28 w-full" />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <p
          className="truncate text-xs font-medium text-foreground"
          title={asset.path}
        >
          {asset.name}
        </p>
        <p
          className="truncate font-mono text-[10px] text-muted-foreground/80"
          title={asset.path}
        >
          {asset.path}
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

        {(asset.modality === "audio" || asset.modality === "video") &&
          !previewUrl &&
          canInlinePreview && (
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
              ) : asset.modality === "video" ? (
                <Film className="h-2.5 w-2.5" />
              ) : (
                <AudioLines className="h-2.5 w-2.5" />
              )}
              {asset.modality === "video" ? "Load Video" : "Load Audio"}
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
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"tree" | "grid">("tree");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});
  const previewMapRef = useRef<Record<string, string>>({});
  const [loadingBatchPreviews, setLoadingBatchPreviews] = useState(false);
  const [modalPreview, setModalPreview] = useState<PreviewModalState | null>(
    null,
  );

  previewMapRef.current = previewMap;

  useEffect(() => {
    return () => {
      for (const url of Object.values(previewMapRef.current)) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const handleLoadedUrl = useCallback((path: string, url: string) => {
    setPreviewMap((prev) => {
      if (prev[path]) {
        URL.revokeObjectURL(url);
        return prev;
      }
      return { ...prev, [path]: url };
    });
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingAssets(true);
    void getDatasetAssets(projectId, {
      page,
      pageSize,
      label: selectedLabel,
      flag: selectedFlag,
      prefix: selectedFolder,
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
  }, [
    projectId,
    page,
    pageSize,
    selectedLabel,
    selectedFlag,
    selectedFolder,
    search,
  ]);

  const classEntries = useMemo(
    () =>
      Object.entries(summary?.class_distribution || assetsData?.labels || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12),
    [summary?.class_distribution, assetsData?.labels],
  );
  const maxClassCount = Math.max(1, ...classEntries.map(([, c]) => c));

  const folderEntries = useMemo(
    () =>
      Object.entries(assetsData?.folders || {}).sort((a, b) =>
        a[0].localeCompare(b[0]),
      ),
    [assetsData?.folders],
  );

  const metadataFiles = summary?.archive_stats?.metadata_entries || [];

  const handlePreviewVisible = async () => {
    if (!assetsData || loadingBatchPreviews) return;
    const candidates = assetsData.assets.filter(
      (a) =>
        (a.modality === "image" || a.modality === "audio") &&
        a.size_bytes <= 8 * 1024 * 1024 &&
        !previewMapRef.current[a.path],
    );
    if (candidates.length === 0) return;
    setLoadingBatchPreviews(true);
    try {
      // Load in tiny concurrent batches of 2 so large S3 archives stay responsive.
      for (let i = 0; i < candidates.length; i += 2) {
        const slice = candidates.slice(i, i + 2);
        await Promise.all(
          slice.map(async (asset) => {
            try {
              const blob = await fetchDatasetMediaPreviewBlob(
                projectId,
                asset.path,
              );
              handleLoadedUrl(asset.path, URL.createObjectURL(blob));
            } catch {
              // skip individual failed previews
            }
          }),
        );
      }
    } finally {
      setLoadingBatchPreviews(false);
    }
  };

  const handleOpenAssetModal = async (
    asset: DatasetAssetItem,
    existingUrl?: string | null,
  ) => {
    const kind =
      asset.modality === "video"
        ? "video"
        : asset.modality === "audio"
          ? "audio"
          : "image";
    if (existingUrl) {
      setModalPreview({
        title: asset.name,
        subtitle: asset.path,
        kind,
        url: existingUrl,
      });
      return;
    }
    setModalPreview({
      title: asset.name,
      subtitle: asset.path,
      kind,
      loading: true,
    });
    try {
      const blob = await fetchDatasetMediaPreviewBlob(projectId, asset.path);
      const url = URL.createObjectURL(blob);
      handleLoadedUrl(asset.path, url);
      setModalPreview({
        title: asset.name,
        subtitle: asset.path,
        kind,
        url,
      });
    } catch {
      setModalPreview({
        title: asset.name,
        subtitle: asset.path,
        kind,
        error: "Could not load preview for this file.",
      });
    }
  };

  const handleOpenMetadataFile = async (memberPath: string) => {
    const fileName = memberPath.split("/").pop() || memberPath;
    setModalPreview({
      title: fileName,
      subtitle: memberPath,
      kind: "text",
      loading: true,
    });
    try {
      const blob = await fetchDatasetMediaPreviewBlob(projectId, memberPath);
      const text = await blob.text();
      setModalPreview({
        title: fileName,
        subtitle: memberPath,
        kind: "text",
        text,
      });
    } catch {
      setModalPreview({
        title: fileName,
        subtitle: memberPath,
        kind: "text",
        error: "Could not read metadata file from archive.",
      });
    }
  };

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

  const hasUnloadedVisible =
    assetsData?.assets.some(
      (a) =>
        (a.modality === "image" || a.modality === "audio") &&
        a.size_bytes <= 8 * 1024 * 1024 &&
        !previewMap[a.path],
    ) ?? false;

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
                {summary?.archive_stats?.total_uncompressed_bytes
                  ? ` · ${formatBytes(summary.archive_stats.total_uncompressed_bytes)} unzipped`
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

        {/* Metadata files inside archive (CSV/JSON/README) */}
        {metadataFiles.length > 0 && (
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <FileText className="h-3.5 w-3.5 text-primary" />
              Metadata & Annotation Files Inside Archive ({metadataFiles.length}
              )
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {metadataFiles.map((entry) => (
                <button
                  key={entry}
                  type="button"
                  onClick={() => void handleOpenMetadataFile(entry)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-[11px] text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10"
                >
                  <FileText className="h-3 w-3 text-muted-foreground" />
                  <span className="max-w-[260px] truncate">{entry}</span>
                </button>
              ))}
            </div>
          </div>
        )}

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

        {/* Unzipped Archive / Asset Browser */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-semibold text-foreground">
                Unzipped Files ({assetsData?.filtered_assets ?? 0}
                {assetsData &&
                assetsData.total_assets !== assetsData.filtered_assets
                  ? ` of ${assetsData.total_assets}`
                  : ""}
                )
              </h3>
              <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setViewMode("tree")}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                    viewMode === "tree"
                      ? "bg-background text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <FolderOpen className="h-3 w-3" />
                  Folders
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                    viewMode === "grid"
                      ? "bg-background text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  Grid
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasUnloadedVisible && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 cursor-pointer gap-1.5 text-xs"
                  disabled={loadingBatchPreviews}
                  onClick={() => void handlePreviewVisible()}
                >
                  {loadingBatchPreviews ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Eye className="h-3 w-3" />
                  )}
                  Preview visible
                </Button>
              )}
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                  placeholder="Filter by path..."
                  className="h-8 w-44 pl-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Filter pills */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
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
            {selectedFolder && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setSelectedFolder(null);
                }}
                className="cursor-pointer rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-medium text-primary"
              >
                folder: {selectedFolder} ×
              </button>
            )}
          </div>

          <div
            className={`grid gap-4 ${
              viewMode === "tree" && folderEntries.length > 0
                ? "lg:grid-cols-[240px_1fr]"
                : "grid-cols-1"
            }`}
          >
            {/* Extracted Folder Tree */}
            {viewMode === "tree" && folderEntries.length > 0 && (
              <div className="max-h-[460px] overflow-y-auto rounded-lg border border-border bg-muted/20 p-2">
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setSelectedFolder(null);
                  }}
                  className={`mb-1 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                    selectedFolder === null
                      ? "bg-primary/12 font-semibold text-primary"
                      : "text-foreground hover:bg-muted"
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">All folders</span>
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {assetsData?.total_assets ?? 0}
                  </span>
                </button>
                <div className="space-y-0.5">
                  {folderEntries.map(([folder, count]) => {
                    const isActive = selectedFolder === folder;
                    return (
                      <button
                        key={folder}
                        type="button"
                        onClick={() => {
                          setPage(1);
                          setSelectedFolder(isActive ? null : folder);
                        }}
                        title={folder}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[11px] transition-colors ${
                          isActive
                            ? "bg-primary/12 font-semibold text-primary"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <Folder className="h-3 w-3 shrink-0" />
                          <span className="truncate">{folder}</span>
                        </span>
                        <span className="shrink-0 text-[10px] tabular-nums">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* File cards */}
            <div className="min-w-0">
              {loadingAssets ? (
                <div className="flex items-center justify-center py-8 text-xs text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading unzipped files...
                </div>
              ) : assetsData && assetsData.assets.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {assetsData.assets.map((asset) => (
                      <MediaAssetCard
                        key={asset.asset_id}
                        projectId={projectId}
                        asset={asset}
                        preloadedUrl={previewMap[asset.path] ?? null}
                        onLoadedUrl={handleLoadedUrl}
                        onOpenPreview={handleOpenAssetModal}
                      />
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Page {assetsData.page} of {assetsData.total_pages} (
                      {assetsData.assets.length} shown · {pageSize} / page)
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setPage(1);
                        }}
                        aria-label="Files per page"
                        className="h-7 rounded border border-border bg-background px-1.5 text-[11px] text-foreground outline-none"
                      >
                        <option value={10}>10 / page</option>
                        <option value={25}>25 / page</option>
                        <option value={50}>50 / page</option>
                      </select>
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
                        className="h-7 cursor-pointer gap-1 px-2.5 text-[11px]"
                        disabled={assetsData.page >= assetsData.total_pages}
                        onClick={() =>
                          setPage((p) =>
                            Math.min(assetsData.total_pages, p + 1),
                          )
                        }
                      >
                        Get next {pageSize}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No files matched the current filter.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Preview Lightbox / Text Reader Modal */}
      <Dialog
        open={modalPreview !== null}
        onOpenChange={(open) => {
          if (!open) setModalPreview(null);
        }}
      >
        <DialogContent className="flex max-h-[85vh] w-full max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="border-b border-border px-4 py-3 text-left">
            <DialogTitle className="truncate pr-6 text-sm font-semibold">
              {modalPreview?.title}
            </DialogTitle>
            {modalPreview?.subtitle && (
              <DialogDescription className="truncate font-mono text-[11px]">
                {modalPreview.subtitle}
              </DialogDescription>
            )}
          </DialogHeader>
          <div className="flex min-h-[200px] flex-1 items-center justify-center overflow-auto p-4">
            {modalPreview?.loading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading preview...
              </div>
            ) : modalPreview?.error ? (
              <p className="text-xs text-destructive">{modalPreview.error}</p>
            ) : modalPreview?.kind === "text" ? (
              <pre className="max-h-[65vh] w-full overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                {modalPreview.text}
              </pre>
            ) : modalPreview?.kind === "image" && modalPreview.url ? (
              // biome-ignore lint/performance/noImgElement: authenticated blob preview URL
              <img
                src={modalPreview.url}
                alt={modalPreview.title}
                className="max-h-[68vh] w-auto max-w-full rounded-md object-contain"
              />
            ) : modalPreview?.kind === "video" && modalPreview.url ? (
              // biome-ignore lint/a11y/useMediaCaption: raw user-uploaded video dataset clip
              <video
                src={modalPreview.url}
                controls
                className="max-h-[68vh] max-w-full rounded-md"
              />
            ) : modalPreview?.kind === "audio" && modalPreview.url ? (
              // biome-ignore lint/a11y/useMediaCaption: raw user-uploaded audio dataset clip
              <audio src={modalPreview.url} controls className="w-full" />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </ScrollArea>
  );
}
