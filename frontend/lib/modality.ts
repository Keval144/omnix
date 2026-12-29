import type { DatasetSummaryResponse } from "@/lib/api";

export type EffectiveModality =
  | "tabular"
  | "array"
  | "image"
  | "audio"
  | "video"
  | "archive";

const EXT_MODALITY_MAP: Record<string, EffectiveModality> = {
  ".csv": "tabular",
  ".xls": "tabular",
  ".xlsx": "tabular",
  ".parquet": "array",
  ".jsonl": "array",
  ".npy": "array",
  ".npz": "array",
  ".h5": "array",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".webp": "image",
  ".wav": "audio",
  ".flac": "audio",
  ".mp3": "audio",
  ".ogg": "audio",
  ".m4a": "audio",
  ".mp4": "video",
  ".mov": "video",
  ".webm": "video",
  ".mkv": "video",
  ".zip": "archive",
};

export function inferModalityFromFileName(
  fileName?: string | null,
): EffectiveModality {
  if (!fileName) return "tabular";
  const idx = fileName.lastIndexOf(".");
  if (idx === -1) return "tabular";
  const ext = fileName.slice(idx).toLowerCase();
  return EXT_MODALITY_MAP[ext] ?? "tabular";
}

export function resolveEffectiveModality(
  dataset?: DatasetSummaryResponse | null,
  fileNameFallback?: string | null,
): EffectiveModality {
  const fromSummary = dataset?.summary?.modality;
  if (
    fromSummary === "image" ||
    fromSummary === "audio" ||
    fromSummary === "video" ||
    fromSummary === "array" ||
    fromSummary === "archive"
  ) {
    return fromSummary;
  }
  const fromField = dataset?.modality;
  if (
    fromField === "image" ||
    fromField === "audio" ||
    fromField === "video" ||
    fromField === "array" ||
    fromField === "archive"
  ) {
    return fromField;
  }
  return inferModalityFromFileName(dataset?.file_name || fileNameFallback);
}

export type ModalityTaskOption = { value: string; label: string };

export const MODALITY_TASK_OPTIONS: Record<
  EffectiveModality,
  ModalityTaskOption[]
> = {
  tabular: [
    { value: "classification", label: "Classification" },
    { value: "regression", label: "Regression" },
    { value: "time_series_forecasting", label: "Time Series Forecasting" },
    { value: "clustering", label: "Clustering" },
    { value: "nlp", label: "NLP / Text" },
    { value: "deep_learning", label: "Deep Learning (PyTorch)" },
  ],
  array: [
    { value: "deep_learning", label: "PyTorch Neural Network" },
    { value: "classification", label: "NN / Tabular Classification" },
    { value: "regression", label: "NN / Tabular Regression" },
    { value: "time_series_forecasting", label: "Sequence / LSTM / 1D-CNN" },
  ],
  image: [
    { value: "computer_vision", label: "Image Classification (PyTorch)" },
    { value: "object_detection", label: "Object Detection (YOLO)" },
    { value: "image_segmentation", label: "Segmentation (SMP / U-Net)" },
    { value: "feature_extraction", label: "Embeddings (CLIP / timm)" },
  ],
  audio: [
    { value: "audio", label: "Audio Classification (AST / Wav2Vec2)" },
    { value: "speech_recognition", label: "Speech Recognition (Whisper ASR)" },
    { value: "audio_tagging", label: "Sound Event Tagging" },
    { value: "speaker_verification", label: "Speaker Verification" },
  ],
  video: [
    { value: "video", label: "Action Recognition (VideoMAE)" },
    { value: "object_tracking", label: "Object Tracking (YOLO + ByteTrack)" },
    { value: "event_detection", label: "Temporal Event Detection" },
    { value: "multimodal_fusion", label: "Audio + Visual Fusion" },
  ],
  archive: [
    { value: "computer_vision", label: "Computer Vision (PyTorch)" },
    { value: "audio", label: "Audio / Speech (torchaudio)" },
    { value: "video", label: "Video / Temporal (PyTorch)" },
    { value: "deep_learning", label: "Deep Learning (PyTorch)" },
  ],
};

export const MODALITY_UI_COPY: Record<
  EffectiveModality,
  {
    badge: string;
    dialogTitle: string;
    dialogDesc: string;
    taskLabel: string;
    targetLabel: string;
    placeholder: string;
    chatHint: string;
  }
> = {
  tabular: {
    badge: "Tabular",
    dialogTitle: "Generate Notebook",
    dialogDesc:
      "Choose your target column, task type, and optional instructions before generating a new .ipynb version.",
    taskLabel: "Problem Type",
    targetLabel: "Target Column",
    placeholder:
      "e.g., Compare LightGBM vs XGBoost, handle class imbalance, include SHAP feature importance...",
    chatHint: 'Or tell chat: "switch to regression"',
  },
  array: {
    badge: "Deep Learning",
    dialogTitle: "Generate PyTorch Notebook",
    dialogDesc:
      "Configure your PyTorch neural network architecture, task type, and training instructions.",
    taskLabel: "Deep Learning Task",
    targetLabel: "Target / Label",
    placeholder:
      "e.g., PyTorch TabularResNet with LayerNorm + SiLU, AdamW + CosineAnnealingLR, torch.amp mixed precision, early stopping, ONNX export...",
    chatHint: 'Or tell chat: "use PyTorch Residual MLP"',
  },
  image: {
    badge: "Computer Vision",
    dialogTitle: "Generate PyTorch Vision Notebook",
    dialogDesc:
      "Configure your PyTorch (timm / torchvision) computer vision pipeline. Export to Google Colab for T4 GPU training.",
    taskLabel: "Vision Task",
    targetLabel: "Detected Classes",
    placeholder:
      "e.g., Fine-tune timm/convnext_tiny with Albumentations, torch.amp mixed precision, confusion matrix, Grad-CAM heatmaps, ONNX export...",
    chatHint: 'Or tell chat: "use timm convnext_tiny"',
  },
  audio: {
    badge: "Audio / Speech",
    dialogTitle: "Generate PyTorch Audio Notebook",
    dialogDesc:
      "Configure your PyTorch (torchaudio / Whisper / AST) audio pipeline. Export to Google Colab for GPU training.",
    taskLabel: "Audio Task",
    targetLabel: "Detected Classes",
    placeholder:
      "e.g., Resample to 16 kHz mono, Log-Mel spectrogram + SpecAugment, fine-tune AST or Whisper, evaluate Macro-F1 / WER...",
    chatHint: 'Or tell chat: "use Whisper ASR"',
  },
  video: {
    badge: "Video / Temporal",
    dialogTitle: "Generate PyTorch Video Notebook",
    dialogDesc:
      "Configure your PyTorch video pipeline (decord / PyAV / VideoMAE). Export to Google Colab for GPU training.",
    taskLabel: "Video Task",
    targetLabel: "Detected Classes",
    placeholder:
      "e.g., Sparse 16-frame sampling with decord/PyAV, normalize VFR, fine-tune VideoMAE with torch.amp + grad accumulation...",
    chatHint: 'Or tell chat: "use VideoMAE"',
  },
  archive: {
    badge: "Archive Bundle",
    dialogTitle: "Generate PyTorch Notebook",
    dialogDesc:
      "Omnix will inspect your .zip bundle and build a PyTorch-first pipeline. Export to Google Colab for GPU training.",
    taskLabel: "Task Type",
    targetLabel: "Detected Classes",
    placeholder:
      "e.g., Extract archive to ./data, use PyTorch DataLoader + pretrained backbone, torch.amp, early stopping, ONNX export...",
    chatHint: 'Or tell chat: "treat this as image classification"',
  },
};
