NOTEBOOK_SECTIONS_TEMPLATES = {
    "tabular_classification": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Dataset"},
        {"key": "eda", "title": "Exploratory Data Analysis"},
        {"key": "class_analysis", "title": "Class Distribution Analysis"},
        {"key": "preprocessing", "title": "Data Preprocessing"},
        {"key": "feature_engineering", "title": "Feature Engineering"},
        {"key": "train_test_split", "title": "Train Test Split"},
        {"key": "model_training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "visualization", "title": "Visualization"},
    ],
    "tabular_regression": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Dataset"},
        {"key": "eda", "title": "Exploratory Data Analysis"},
        {"key": "target_analysis", "title": "Target Distribution Analysis"},
        {"key": "preprocessing", "title": "Data Preprocessing"},
        {"key": "feature_engineering", "title": "Feature Engineering"},
        {"key": "train_test_split", "title": "Train Test Split"},
        {"key": "model_training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "residual_analysis", "title": "Residual Analysis"},
        {"key": "visualization", "title": "Visualization"},
    ],
    "nlp": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Dataset"},
        {"key": "text_exploration", "title": "Text Exploration"},
        {"key": "text_cleaning", "title": "Text Cleaning"},
        {"key": "tokenization", "title": "Tokenization"},
        {"key": "vectorization", "title": "Vectorization / Embeddings"},
        {"key": "train_test_split", "title": "Train Test Split"},
        {"key": "model_training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "visualization", "title": "Visualization"},
    ],
    "time_series": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Dataset"},
        {"key": "time_exploration", "title": "Time Series Exploration"},
        {"key": "decomposition", "title": "Time Series Decomposition"},
        {"key": "preprocessing", "title": "Data Preprocessing"},
        {"key": "feature_engineering", "title": "Time-Based Feature Engineering"},
        {"key": "train_test_split", "title": "Time-Based Train Test Split"},
        {"key": "model_training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "forecasting", "title": "Forecasting"},
        {"key": "visualization", "title": "Visualization"},
    ],
    "deep_learning": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Dataset"},
        {"key": "preprocessing", "title": "Data Preprocessing"},
        {"key": "dataset_split", "title": "Train/Validation/Test Split"},
        {"key": "model_architecture", "title": "Model Architecture"},
        {"key": "model_compilation", "title": "Model Compilation"},
        {"key": "callbacks", "title": "Callbacks & Early Stopping"},
        {"key": "training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "visualization", "title": "Training Visualization"},
    ],
    "computer_vision": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Images"},
        {"key": "preprocessing", "title": "Image Preprocessing"},
        {"key": "augmentation", "title": "Data Augmentation"},
        {"key": "train_test_split", "title": "Train Test Split"},
        {"key": "model_architecture", "title": "Model Architecture"},
        {"key": "training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "visualization", "title": "Results Visualization"},
    ],
    "audio": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Audio Dataset"},
        {"key": "audio_exploration", "title": "Audio Exploration (SR / Duration / Clipping)"},
        {"key": "preprocessing", "title": "Resampling & Spectrogram Extraction"},
        {"key": "augmentation", "title": "SpecAugment & Audio Augmentation"},
        {"key": "train_test_split", "title": "Speaker-Safe Train/Val/Test Split"},
        {"key": "model_architecture", "title": "Model Architecture (AST / Wav2Vec2 / CNN)"},
        {"key": "training", "title": "Model Training (AMP + Early Stopping)"},
        {"key": "model_saving", "title": "Model Saving & ONNX Export"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "visualization", "title": "Spectrogram & Training Visualization"},
    ],
    "video": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Video Manifest & Clips"},
        {"key": "video_exploration", "title": "Video Metadata Exploration (FPS / Codec / VFR)"},
        {"key": "frame_sampling", "title": "Sparse Frame Sampling"},
        {"key": "augmentation", "title": "Spatio-Temporal Augmentation"},
        {"key": "train_test_split", "title": "Source-Grouped Train/Val/Test Split"},
        {"key": "model_architecture", "title": "Model Architecture (VideoMAE / TimeSformer / YOLO)"},
        {"key": "training", "title": "Model Training (AMP + Grad Accum)"},
        {"key": "model_saving", "title": "Model Saving & Export"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "visualization", "title": "Keyframe & Predictions Visualization"},
    ],
    "text_generation": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Dataset"},
        {"key": "text_cleaning", "title": "Text Cleaning"},
        {"key": "tokenization", "title": "Tokenization"},
        {"key": "vocabulary", "title": "Vocabulary Building"},
        {"key": "sequences", "title": "Sequence Creation"},
        {"key": "train_test_split", "title": "Train Test Split"},
        {"key": "model_architecture", "title": "Language Model Architecture"},
        {"key": "training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "generation", "title": "Text Generation"},
    ],
    "default": [
        {"key": "imports", "title": "Import Libraries"},
        {"key": "data_loading", "title": "Load Dataset"},
        {"key": "eda", "title": "Exploratory Data Analysis"},
        {"key": "preprocessing", "title": "Data Preprocessing"},
        {"key": "feature_engineering", "title": "Feature Engineering"},
        {"key": "train_test_split", "title": "Train Test Split"},
        {"key": "model_training", "title": "Model Training"},
        {"key": "model_saving", "title": "Model Saving"},
        {"key": "evaluation", "title": "Model Evaluation"},
        {"key": "visualization", "title": "Visualization"},
    ],
}

PROBLEM_PROMPTS = {
    "tabular_classification": """You are a principal machine learning engineer building a production-grade tabular classification notebook.

Do NOT brute-force giant grids or heavy ensembles indiscriminately. Select models sized to the actual dataset rows, imbalance, and leakage profile, explicitly guard against overfitting and underfitting, and ship a reloadable production artifact.

Machine Learning Knowledge:
{context}

Dataset Information:
{dataset_info}

Dataset filename: {file_name}

Production Engineering Requirements:
- Data Loading & Audit: use exact detected CSV delimiter (`sep=...`), check dtypes, missingness, duplicates, ID-like columns, and constant columns
- Leakage Prevention: drop exact duplicate rows and ID/constant columns BEFORE train/test splitting; fit ALL imputers/scalers/encoders strictly inside scikit-learn `Pipeline`/`ColumnTransformer`
- Smart Model Selection (NO brute force):
  1. Floor check: `DummyClassifier(strategy='most_frequent')`
  2. Simple interpretable baseline: `LogisticRegression` (with `StandardScaler`/`RobustScaler`)
  3. Regularized non-linear candidates sized to row count (e.g., `HistGradientBoostingClassifier` with early stopping & l2_regularization + `RandomForestClassifier` with bounded `max_depth`/`min_samples_leaf` on small data)
  Compare via 5-fold `StratifiedKFold` CV on the exact same folds; apply parsimony tie-break (prefer simpler, better-calibrated model if within 0.01 primary metric!)
- Metrics & Imbalance: if class imbalance ratio >= 2.5x, use `class_weight='balanced'`, PR-AUC + Macro-F1 + tuned OOF threshold (NOT raw accuracy). Also report ROC-AUC, Brier calibration score, and confusion matrix
- Overfitting / Underfitting Check: compare Train vs CV (mean +/- std) vs Holdout Test scores and print an explicit verdict (`HEALTHY FIT`, `OVERFITTING RISK`, or `UNDERFITTING RISK`) with actionable remediation
- Production Saving & Smoke Test: bundle `{{"pipeline", "feature_columns", "target_column", "classes", "threshold", "metrics"}}` with `joblib.dump('model_bundle.joblib')`, reload from disk, and verify a 1-row `predict_sample()` call
- Visualization: CV comparison bar chart, confusion matrix, ROC/PR curve, and permutation feature importance

Return ONLY valid JSON with these exact keys:
{{
"imports": "",
"data_loading": "",
"eda": "",
"class_analysis": "",
"preprocessing": "",
"feature_engineering": "",
"train_test_split": "",
"model_training": "",
"model_saving": "",
"evaluation": "",
"visualization": ""
}}

Rules:
- Return JSON only, no markdown outside Python comments
- Every key MUST contain valid, runnable, non-empty Python executing top-to-bottom as ONE cohesive script sharing variable names
- No `pass` stubs, no undefined variables, no brute-force giant GridSearchCV""",

    "tabular_regression": """You are a principal machine learning engineer building a production-grade tabular regression notebook.

Do NOT brute-force heavy models indiscriminately. Select regularized models matched to dataset size and target skewness, prevent leakage, diagnose overfitting/underfitting explicitly, and ship a reloadable production artifact.

Machine Learning Knowledge:
{context}

Dataset Information:
{dataset_info}

Dataset filename: {file_name}

Production Engineering Requirements:
- Data Loading & Audit: exact detected CSV delimiter, dtypes, missingness, duplicates, constant & ID-like columns
- Target Analysis: inspect skewness, outliers, and non-negativity; if heavily skewed (`|skew| >= 1.5` and strictly positive), use `TransformedTargetRegressor(func=np.log1p, inverse_func=np.expm1)`
- Leakage Prevention: drop exact duplicates, constant cols, and ID cols BEFORE splitting; keep all preprocessing inside `Pipeline`/`ColumnTransformer`
- Smart Model Selection (NO brute force):
  1. Floor check: `DummyRegressor(strategy='median')`
  2. Linear baseline: `Ridge` (scaled numeric + one-hot categorical)
  3. Regularized non-linear candidates (`HistGradientBoostingRegressor` with early stopping & l2_regularization + bounded `RandomForestRegressor`)
  Compare via 5-fold KFold CV on RMSE, MAE, and R²; apply parsimony tie-break when linear matches complex within 1%
- Overfitting / Underfitting Check: compare Train vs CV (mean +/- std) vs Holdout Test RMSE/R² and print an explicit verdict with remediation
- Residual Diagnostics: mean bias, residual std, heteroscedasticity check, and top-5 worst outlier errors
- Production Saving & Smoke Test: bundle pipeline + feature schema + metrics with `joblib.dump('model_bundle.joblib')`, reload, and run a 1-row `predict_sample()` check
- Visualization: actual vs predicted scatter (with y=x diagonal), residual histogram, residuals vs predicted plot, and permutation importance

Return ONLY valid JSON with these exact keys:
{{
"imports": "",
"data_loading": "",
"eda": "",
"target_analysis": "",
"preprocessing": "",
"feature_engineering": "",
"train_test_split": "",
"model_training": "",
"model_saving": "",
"evaluation": "",
"residual_analysis": "",
"visualization": ""
}}

Rules:
- Return JSON only, no markdown outside Python comments
- Every key MUST contain valid, runnable, non-empty Python executing top-to-bottom as ONE cohesive script sharing variable names
- No `pass` stubs, no undefined variables, no brute-force giant GridSearchCV""",

                                    "nlp": """You are a senior NLP engineer specializing in text classification and sentiment analysis.

                                Generate a Kaggle-style NLP notebook.

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Problem type: NLP (Text Classification/Sentiment Analysis)
                                Recommended approaches: TF-IDF + Logistic Regression, BERT, DistilBERT, transformers
                                Evaluation metrics: accuracy, f1-score, precision, recall

                                Model Saving: Save trained model, tokenizer, vectorizer to disk using joblib or pickle. Include code to save and load back for predictions.

                                Return ONLY valid JSON with the following structure:

                                {{
                                "imports": "",
                                "data_loading": "",
                                "text_exploration": "",
                                "text_cleaning": "",
                                "tokenization": "",
                                "vectorization": "",
                                "train_test_split": "",
                                "model_training": "",
                                "model_saving": "",
                                "evaluation": "",
                                "visualization": ""
                                }}

                                Rules:
                                - Return JSON only
                                - Do not include explanations
                                - Only Python code inside the fields""",

                                    "time_series": """You are a senior data scientist specializing in time series forecasting.

                                Generate a Kaggle-style time series forecasting notebook.

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Problem type: Time Series Forecasting
                                Recommended approaches: ARIMA, Prophet, LSTM, XGBoost with lag features
                                Evaluation metrics: RMSE, MAE, MAPE, SMAPE

                                Model Saving: Save trained model to disk using appropriate method (joblib for sklearn, torch.save() for PyTorch state_dict). Include code for saving and loading.

                                Return ONLY valid JSON with the following structure:

                                {{
                                "imports": "",
                                "data_loading": "",
                                "time_exploration": "",
                                "decomposition": "",
                                "preprocessing": "",
                                "feature_engineering": "",
                                "train_test_split": "",
                                "model_training": "",
                                "model_saving": "",
                                "evaluation": "",
                                "forecasting": "",
                                "visualization": ""
                                }}

                                Rules:
                                - Return JSON only
                                - Do not include explanations
                                - Only Python code inside the fields""",

                                    "deep_learning": """You are a principal deep learning engineer specializing in production PyTorch pipelines.

                                Generate a complete, runnable, professional-grade PyTorch notebook (never TensorFlow/Keras, never sklearn-only fallback).

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Problem type: Deep Learning / Neural Network / Tensor Array
                                Requirements:
                                - Reproducible seed_everything(42) and device helper supporting cuda, mps, and cpu
                                - Inspect shapes, dtypes, NaN/Inf, dead constant features, and estimated VRAM before training
                                - Memory-safe loading (mmap_mode='r' for .npy, safe zip extraction if archive)
                                - Fit scalers/normalizers strictly on the training split to prevent data leakage
                                - Architecture: PyTorch nn.Module TabularResNet / Residual MLP (or 1D-CNN for sequence tensors) with LayerNorm, SiLU, Dropout — and compare against a fast linear or HistGradientBoosting baseline when 2D tabular-like so you PROVE deep learning adds value instead of brute-forcing it
                                - Training: AdamW (weight_decay decoupled from norm/bias), CosineAnnealingLR warmup, device-safe torch.amp mixed precision (`enabled=(DEVICE.type == 'cuda')`), gradient clipping (1.0), early stopping restoring the best validation checkpoint, tracking train & val loss/metric every epoch
                                - Overfitting / Underfitting Diagnosis: print explicit fit verdict comparing train vs val loss/score gap with concrete remediation
                                - Evaluation: task-appropriate metrics (Macro-F1/ROC-AUC/confusion matrix/ECE or RMSE/MAE/R^2/residuals), calibration/error check, and training curves
                                - Saving & Smoke Test: `torch.save()` checkpoint with `state_dict`, normalization stats, architecture config; reload and verify `predict_sample()` output; plus optional ONNX export
                                - Every single JSON key MUST contain clean, syntactically valid, non-empty Python code

                                Return ONLY valid JSON with the following structure:

                                {{
                                "imports": "",
                                "data_loading": "",
                                "preprocessing": "",
                                "dataset_split": "",
                                "model_architecture": "",
                                "model_compilation": "",
                                "callbacks": "",
                                "training": "",
                                "model_saving": "",
                                "evaluation": "",
                                "visualization": ""
                                }}

                                Rules:
                                - Return JSON only
                                - Do not include explanations outside Python comments
                                - Only valid, runnable Python code inside every field (no empty strings, no syntax errors, no `pass` stubs)
                                - Cells MUST execute top-to-bottom as ONE cohesive script sharing variable names (`train_loader`, `val_loader`, `class_names`, `model`, `DEVICE`, `history`, `cm`) — do NOT just write disconnected `def` helper functions that are never called
                                - Prefer `torchvision.transforms` (do NOT use `A.RandomErasing`, and do NOT use `model.features` on `timm` models — use `model.get_classifier()`)
                                - NEVER hardcode `.to('cuda')` or `GradScaler('cuda')` unguarded; always use `DEVICE = torch.device('cuda' if torch.cuda.is_available() else 'mps' if ... else 'cpu')` and `enabled=(DEVICE.type == 'cuda')`""",

                                    "computer_vision": """You are a principal computer vision engineer specializing in production PyTorch pipelines.

                                Generate a complete, runnable, professional-grade PyTorch computer vision notebook (NEVER use pandas DataFrames for raw images, NEVER use sklearn RandomForest/ColumnTransformer, NEVER use TensorFlow/Keras or legacy image generators).

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Problem type: Computer Vision (Image Classification)
                                Requirements:
                                - Safe .zip extraction (validate against zip-slip '..' paths) if the dataset filename ends in .zip
                                - Auto-discover nested train/val/test folders (e.g. data/<wrapper>/train & val) OR perform a clean stratified split if only class folders exist
                                - Deep image audit: count valid/corrupt images, inspect color modes (RGB/RGBA/L), resolution/aspect-ratio distribution, class imbalance, and check cross-split exact SHA-256 duplicates for leakage
                                - Always apply ImageOps.exif_transpose() and .convert('RGB') in the dataset/transforms pipeline
                                - Augmentation: strong train transforms (RandomResizedCrop, HorizontalFlip, ColorJitter, RandomErasing) and clean deterministic val transforms with ImageNet normalization
                                - Imbalance handling: WeightedRandomSampler or class-weighted CrossEntropyLoss with label_smoothing when classes are skewed
                                - Architecture: pretrained timm backbone sized to dataset scale (e.g., `convnext_tiny` for <5k images with graceful fallback to `torchvision.models.resnet18` — explicitly explain why transfer learning beats training from scratch or giant ViTs that overfit small datasets)
                                - Training: device helper (cuda/mps/cpu), device-safe torch.amp mixed precision (`enabled=(DEVICE.type == 'cuda')`), two-stage fine-tuning (frozen head warmup -> differential LR unfreeze), AdamW (weight_decay decoupled from norm/bias) + CosineAnnealingLR, gradient clipping (1.0), tracking BOTH train & val loss + Macro-F1 EVERY epoch, restoring best validation Macro-F1 checkpoint
                                - Overfitting / Underfitting Diagnosis: automatically inspect train-vs-val loss & Macro-F1 gap and print an explicit verdict (`HEALTHY FIT`, `OVERFITTING RISK`, or `UNDERFITTING RISK`) with exact remediation
                                - Saving & Smoke Test: `torch.save()` checkpoint bundling `state_dict`, class names, `img_size`, `mean`/`std`, `model_name`, and metrics; reload checkpoint and run a `predict_image()` smoke test on 1 val image; plus optional `torch.onnx.export`
                                - Evaluation & Visualization: Macro-F1, balanced accuracy, Expected Calibration Error (ECE), classification report, confusion matrix, top-k highest-loss misclassified examples (inside `with torch.no_grad():`), and loss + F1 learning curves
                                - Every single JSON key MUST contain clean, syntactically valid, non-empty Python code

                                Return ONLY valid JSON with the following structure:

                                {{
                                "imports": "",
                                "data_loading": "",
                                "preprocessing": "",
                                "augmentation": "",
                                "train_test_split": "",
                                "model_architecture": "",
                                "training": "",
                                "model_saving": "",
                                "evaluation": "",
                                "visualization": ""
                                }}

                                Rules:
                                - Return JSON only
                                - Do not include explanations outside Python comments
                                - Only valid, runnable Python code inside every field (no empty strings, no syntax errors, no `pass` stubs)
                                - Cells MUST execute top-to-bottom as ONE cohesive script sharing variable names (`train_loader`, `val_loader`, `class_names`, `model`, `DEVICE`, `history`, `cm`) — do NOT just write disconnected `def` helper functions that are never called
                                - Prefer `torchvision.transforms` (do NOT use `A.RandomErasing`, and do NOT use `model.features` on `timm` models — use `model.get_classifier()`)
                                - NEVER hardcode `.to('cuda')` or `GradScaler('cuda')` unguarded; always use `DEVICE = torch.device('cuda' if torch.cuda.is_available() else 'mps' if ... else 'cpu')` and `enabled=(DEVICE.type == 'cuda')`""",

                                    "text_generation": """You are a senior NLP engineer specializing in text generation and language modeling.

                                Generate a Kaggle-style text generation notebook.

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Problem type: Text Generation / Language Modeling
                                Recommended approaches: LSTM, GRU, Transformer, GPT-style models

                                Model Saving: Save model weights, tokenizer, and vocabulary to disk using torch.save() for PyTorch models and save_pretrained()/pickle for tokenizers and metadata.

                                Return ONLY valid JSON with the following structure:

                                {{
                                "imports": "",
                                "data_loading": "",
                                "text_cleaning": "",
                                "tokenization": "",
                                "vocabulary": "",
                                "sequences": "",
                                "train_test_split": "",
                                "model_architecture": "",
                                "training": "",
                                "model_saving": "",
                                "generation": ""
                                }}

                                Rules:
                                - Return JSON only
                                - Do not include explanations
                                - Only Python code inside the fields""",

                                    "default": """You are a senior machine learning engineer.

                                Generate a Kaggle-style machine learning notebook.

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Model Saving: Save trained model to disk using joblib.dump() or pickle. Include code for saving and loading the model for predictions.

                                Return ONLY valid JSON with the following structure:

                                {{
                                "imports": "",
                                "data_loading": "",
                                "eda": "",
                                "preprocessing": "",
                                "feature_engineering": "",
                                "train_test_split": "",
                                "model_training": "",
                                "model_saving": "",
                                "evaluation": "",
                                "visualization": ""
                                }}

                                Rules:
                                - Return JSON only
                                - Do not include explanations
                                - Only Python code inside the fields""",
}


SECTION_DESCRIPTIONS: dict[str, str] = {
    "imports": (
        "Import the core Python data science, preprocessing, modeling, and evaluation libraries. "
        "Keeping all imports together makes dependencies easy to verify before running the pipeline."
    ),
    "data_loading": (
        "Load the raw dataset into a pandas DataFrame using the detected file format and delimiter, "
        "then inspect the first few rows and shape to confirm columns parsed cleanly."
    ),
    "eda": (
        "Perform Exploratory Data Analysis (EDA) to inspect column types, missing values, summary "
        "statistics, and duplicate rows so preprocessing decisions are grounded in the actual data."
    ),
    "class_analysis": (
        "Inspect the target variable's class distribution and check for class imbalance. "
        "Imbalanced targets may require stratified splits, class weights, or F1/ROC-AUC instead of accuracy."
    ),
    "target_analysis": (
        "Examine the continuous target distribution, range, and skewness. "
        "Heavily skewed targets often benefit from log transformation or outlier inspection."
    ),
    "preprocessing": (
        "Separate features (`X`) from the target (`y`), handle missing values with imputation, "
        "and encode categorical variables inside a scikit-learn `ColumnTransformer` to prevent data leakage."
    ),
    "feature_engineering": (
        "Create informative domain features, ratios, or interactions and drop non-predictive ID columns "
        "to help downstream models capture stronger signal."
    ),
    "train_test_split": (
        "Split the dataset into separate training and holdout test sets so evaluation measures "
        "generalization on unseen data rather than memorized training examples."
    ),
    "model_training": (
        "Fit a baseline machine learning pipeline that bundles preprocessing with the estimator, "
        "ensuring consistent transformations during both training and inference."
    ),
    "model_saving": (
        "Persist the trained pipeline (preprocessing + model) to disk with `joblib` so it can be "
        "reloaded later for batch or API inference without retraining."
    ),
    "evaluation": (
        "Evaluate holdout predictions using task-appropriate metrics (e.g., classification report, "
        "ROC-AUC, RMSE, MAE, R²) to quantify strengths and failure modes."
    ),
    "residual_analysis": (
        "Inspect prediction residuals (`actual - predicted`) to check for systematic bias, "
        "heteroscedasticity, or large outlier errors across value ranges."
    ),
    "visualization": (
        "Visualize key results—such as actual vs. predicted values, confusion matrices, or "
        "feature importances—to interpret model behavior clearly."
    ),
    "text_exploration": "Inspect text lengths, sample documents, missing entries, and label balance.",
    "text_cleaning": "Normalize raw text by handling nulls, casing, noise, and unwanted tokens.",
    "tokenization": "Split cleaned documents into tokens suitable for feature extraction or transformers.",
    "vectorization": "Convert text tokens into numeric features (e.g., TF-IDF or embeddings) for modeling.",
    "time_exploration": "Parse timestamps, sort chronologically, check sampling frequency, and inspect trends.",
    "decomposition": "Decompose the series into trend, seasonal, and residual components.",
    "forecasting": "Generate future forecasts and compare them against the holdout validation window.",
    "dataset_split": "Partition data into train, validation, and test sets to tune safely without leakage.",
    "model_architecture": "Define the neural network layers, activations, and regularization structure.",
    "model_compilation": "Configure the optimizer, loss function, and tracked metrics for training.",
    "callbacks": "Add early stopping and learning-rate scheduling to avoid overfitting and speed convergence.",
    "training": "Train the model across epochs while monitoring validation performance.",
    "augmentation": "Apply realistic image transformations to improve generalization on unseen images.",
    "vocabulary": "Build the token-to-index vocabulary mapping from the training corpus.",
    "sequences": "Construct fixed-length input/target token sequences for language model training.",
    "generation": "Sample new text sequences from the trained language model.",
}


def get_section_description(key: str, domain: str | None = None, problem_type: str | None = None) -> str:
    dom = (domain or "").lower()
    prob = (problem_type or "").lower()
    if dom in {"computer_vision", "image"} or prob in {"computer_vision", "image"}:
        cv_overrides = {
            "imports": "Import PyTorch, torchvision/timm, PIL, NumPy, scikit-learn metrics, and Matplotlib, plus set reproducible seeds and CUDA/MPS/CPU device detection.",
            "data_loading": "Safely extract the image archive (blocking zip-slip paths) and auto-discover `train/`, `val/`, and `test/` class directories or manifest labels.",
            "preprocessing": "Audit valid vs corrupt images, color modes (RGB/RGBA/L), resolution/aspect-ratio distribution, class imbalance, and cross-split SHA-256 duplicate leakage.",
            "augmentation": "Build leak-free `torchvision` training augmentations (RandomResizedCrop, Flip, ColorJitter, RandomErasing) and deterministic validation normalization transforms.",
            "train_test_split": "Construct PyTorch `Dataset` and `DataLoader` objects using existing splits (or a stratified split), with optional `WeightedRandomSampler` for imbalanced classes.",
            "model_architecture": "Load a pretrained `timm` backbone (ConvNeXt) with graceful fallback to `torchvision` ResNet-18 and configure the classification head for the detected classes.",
            "training": "Run two-stage PyTorch fine-tuning (frozen head warmup → differential LR unfreeze) with device-safe AMP, AdamW, cosine LR decay, gradient clipping, and best Macro-F1 checkpointing.",
            "model_saving": "Save the best checkpoint (`state_dict`, class names, image size, normalization stats, backbone name) with `torch.save()` and export an ONNX artifact for inference.",
            "evaluation": "Evaluate the restored best checkpoint on validation data using Macro-F1, balanced accuracy, per-class precision/recall, confusion matrix, and top-k highest-loss error analysis.",
            "visualization": "Plot training/validation loss & F1 curves, sample augmented images, and confusion matrix heatmap to diagnose underfitting, overfitting, and class confusion.",
        }
        if key in cv_overrides:
            return cv_overrides[key]
    if dom in {"audio"} or prob in {"audio"}:
        audio_overrides = {
            "imports": "Import PyTorch, `torchaudio` (with safe fallback checks), NumPy, scikit-learn metrics, and Matplotlib, with reproducible seeds and device detection.",
            "data_loading": "Safely extract the audio archive and index audio paths with folder/label metadata.",
            "audio_exploration": "Audit sample rates, mono/stereo channels, duration distribution, clipping, and near-silent clips before feature extraction.",
            "preprocessing": "Resample consistently (e.g., 16 kHz mono), pad/crop clips, and compute normalized Log-Mel Spectrograms inside a PyTorch `Dataset`.",
            "augmentation": "Apply SpecAugment (frequency and time masking) strictly on the training split to improve acoustic robustness.",
            "train_test_split": "Split audio clips safely (prefer speaker/session groups when available) and create train/val `DataLoader`s.",
            "model_architecture": "Initialize a 2D-CNN / pretrained backbone (ResNet/AST/Wav2Vec2 style) adapted for single-channel Log-Mel spectrograms.",
            "training": "Train with AdamW, CosineAnnealingLR, device-safe AMP, gradient clipping, and early stopping on validation Macro-F1.",
            "model_saving": "Save model weights, class mapping, sample rate, and Mel spectrogram parameters via `torch.save()` with optional ONNX export.",
            "evaluation": "Report Macro-F1, balanced accuracy, per-class metrics, and confusion matrix on holdout audio clips.",
            "visualization": "Visualize sample Log-Mel spectrograms, training curves, and the confusion matrix.",
        }
        if key in audio_overrides:
            return audio_overrides[key]
    if dom in {"video"} or prob in {"video"}:
        video_overrides = {
            "imports": "Import PyTorch, `torchvision.io`, NumPy, scikit-learn metrics, and Matplotlib, with reproducible seeds and device detection.",
            "data_loading": "Safely extract video files (if archived) and build a lightweight path + label manifest without loading raw frames into RAM.",
            "video_exploration": "Inspect clip durations, frame counts, resolutions, and FPS/VFR flags to size sparse frame sampling safely.",
            "frame_sampling": "Implement uniform sparse clip sampling (`T=8..16` frames per clip) inside a streaming PyTorch `Dataset`.",
            "augmentation": "Apply spatially consistent augmentations across all frames in each clip so temporal motion stays coherent.",
            "train_test_split": "Create source-safe train/val splits and memory-bounded `DataLoader`s.",
            "model_architecture": "Load a pretrained spatio-temporal backbone (e.g., `r3d_18`, VideoMAE, or TimeSformer) matched to the number of classes.",
            "training": "Train with gradient accumulation, device-safe AMP, AdamW, cosine LR decay, and best validation checkpoint restoration.",
            "model_saving": "Persist weights, class names, `num_frames`, and frame size with `torch.save()` for reproducible inference.",
            "evaluation": "Report Top-1/Top-K accuracy, Macro-F1, and confusion matrix across holdout video clips.",
            "visualization": "Display sampled keyframe contact sheets and training/validation loss & F1 curves.",
        }
        if key in video_overrides:
            return video_overrides[key]
    if dom in {"deep_learning", "array"} or prob in {"deep_learning", "array"}:
        dl_overrides = {
            "imports": "Import PyTorch, NumPy, scikit-learn preprocessing/metrics, and Matplotlib, with reproducible seeding and CUDA/MPS/CPU device detection.",
            "data_loading": "Load tensor/array/parquet data safely (using `mmap_mode='r'` for `.npy` where appropriate) and verify shapes and dtypes.",
            "preprocessing": "Audit NaN/Inf/constant features, impute safely, and fit scalers strictly on the training split to avoid data leakage.",
            "dataset_split": "Create stratified train/validation/test splits and wrap tensors in PyTorch `TensorDataset` / `DataLoader`.",
            "model_architecture": "Define a regularized PyTorch `TabularResNet` (`LayerNorm`, `SiLU`, `Dropout`, residual connections).",
            "model_compilation": "Configure task-appropriate loss (`CrossEntropyLoss` / `BCEWithLogitsLoss` / `SmoothL1Loss`), `AdamW`, and `CosineAnnealingLR`.",
            "callbacks": "Implement early stopping, gradient clipping, and best-validation checkpoint tracking.",
            "training": "Run the PyTorch training loop with device-safe AMP, validation tracking, and best-checkpoint restoration.",
            "model_saving": "Save `state_dict`, scaler/preprocessing metadata, and input/output dimensions with `torch.save()` plus ONNX export.",
            "evaluation": "Evaluate the restored best checkpoint on the holdout test set with task-appropriate metrics and error breakdown.",
            "visualization": "Plot training/validation loss & metric curves plus confusion matrix or residual diagnostics.",
        }
        if key in dl_overrides:
            return dl_overrides[key]
    return SECTION_DESCRIPTIONS.get(key, "")


def get_template_key(problem_type: str, domain: str) -> str:
    if domain == "audio" or problem_type == "audio":
        return "audio"
    if domain == "video" or problem_type == "video":
        return "video"
    if domain == "computer_vision" or problem_type == "computer_vision":
        return "computer_vision"
    if domain == "deep_learning" or problem_type == "deep_learning":
        return "deep_learning"
    if domain == "nlp" and problem_type == "text_generation":
        return "text_generation"
    if domain == "nlp":
        return "nlp"
    if domain == "time_series" or problem_type == "time_series_forecasting":
        return "time_series"
    if problem_type == "classification":
        return "tabular_classification"
    if problem_type == "regression":
        return "tabular_regression"
    return "default"


def get_notebook_sections(problem_type: str, domain: str) -> list[dict]:
    key = get_template_key(problem_type, domain)
    return NOTEBOOK_SECTIONS_TEMPLATES.get(key, NOTEBOOK_SECTIONS_TEMPLATES["default"])


def _compact_dataset_info(dataset_info: dict, max_sample_rows: int = 3) -> str:
    """Format dataset metadata compactly with sizing/risk hints so prompts pick the right production model."""
    lines: list[str] = []
    rows = dataset_info.get("rows")
    if rows is not None:
        lines.append(f"rows: {rows}")
        try:
            r_int = int(rows)
            tier = "tiny (<500)" if r_int < 500 else "small (<5k)" if r_int < 5000 else "medium (5k-50k)" if r_int < 50000 else "large (50k+)"
            lines.append(f"dataset_size_tier: {tier} (size model complexity accordingly — avoid brute-force grids or over-parameterized models!)")
        except (TypeError, ValueError):
            pass
    if "columns" in dataset_info:
        lines.append(f"columns: {dataset_info['columns']}")
    if delimiter := dataset_info.get("delimiter"):
        lines.append(f"csv_delimiter: {delimiter!r} (MUST pass sep={delimiter!r} to pd.read_csv)")
    if col_names := dataset_info.get("column_names"):
        lines.append(f"column_names: {col_names}")
    if col_types := dataset_info.get("column_types"):
        lines.append(f"column_types: {col_types}")
    if missing := dataset_info.get("missing_values"):
        nonzero_missing = {k: v for k, v in missing.items() if v}
        lines.append(f"missing_values: {nonzero_missing if nonzero_missing else 'none'}")
    if num_summary := dataset_info.get("numeric_summary"):
        if isinstance(num_summary, dict) and num_summary:
            compact_stats = {
                str(k): {sk: sv for sk, sv in v.items() if sk in {"min", "median", "max", "mean", "std"}}
                for k, v in list(num_summary.items())[:25]
                if isinstance(v, dict)
            }
            if compact_stats:
                lines.append(f"numeric_summary: {compact_stats}")
    if recipe := dataset_info.get("cleaning_recipe"):
        if isinstance(recipe, list) and recipe:
            steps = [str(s.get("summary_note") or s.get("op")) for s in recipe[-15:] if isinstance(s, dict)]
            if steps:
                lines.append(
                    "already_applied_cleaning_steps (data file already has these applied; document them in preprocessing, do not double-drop rows): "
                    + "; ".join(steps)
                )
    for key in (
        "modality",
        "problem_type",
        "domain",
        "complexity",
        "is_archive",
        "asset_count",
        "class_distribution",
        "split_distribution",
        "formats",
        "color_modes",
        "top_resolutions",
        "resolution_stats",
        "recommended_input_size",
        "corrupt_count",
        "duplicate_count",
        "cross_split_duplicate_count",
        "sample_rates",
        "channels",
        "total_duration_s",
        "duration_stats",
        "clipping_count",
        "silent_count",
        "codecs",
        "avg_fps",
        "vfr_count",
        "no_audio_count",
        "estimated_vram_mb",
        "suggested_models",
        "advisor",
        "archive_stats",
        "warnings",
    ):
        if key in dataset_info and dataset_info[key] is not None:
            lines.append(f"{key}: {dataset_info[key]}")
    if sample_rows := dataset_info.get("sample_rows"):
        lines.append(f"sample_rows ({min(len(sample_rows), max_sample_rows)}): {sample_rows[:max_sample_rows]}")
    return "\n".join(lines) if lines else str(dataset_info)


def build_notebook_prompt(
    rag_context: str,
    dataset_info: dict,
    file_name: str,
    target_column: str | None = None,
    instructions: str | None = None,
    previous_version_context: str | None = None,
) -> str:
    import textwrap

    problem_type = dataset_info.get("problem_type", "classification")
    domain = dataset_info.get("domain", "tabular")

    template_key = get_template_key(problem_type, domain)
    prompt_template = textwrap.dedent(PROBLEM_PROMPTS.get(template_key, PROBLEM_PROMPTS["default"])).strip()
    # Normalize accidental deep indentation on continuation lines inside PROBLEM_PROMPTS.
    prompt_template = "\n".join(line.lstrip() for line in prompt_template.splitlines())

    prompt = prompt_template.format(
        context=rag_context,
        dataset_info=_compact_dataset_info(dataset_info),
        file_name=file_name,
    )

    extra_lines: list[str] = [
        "Documentation, Creativity & Code Quality Rule: Write clean, runnable Python code with creative, high-signal feature engineering and thoughtful diagnostics (e.g., checking for target leakage, class/target skew, subtle correlations, or distribution traps where relevant). Add clear, educational inline comments explaining *why* each key decision is made—not just what the code does—covering delimiter choice, missing value strategy, dropped columns, split rationale, model choice, and how to interpret metrics and failure modes."
    ]
    if target_column:
        extra_lines.append(f"Selected Target Column: {target_column} (use this exact column as y)")
    if instructions and instructions.strip():
        extra_lines.append(f"Additional User Instructions:\n{instructions.strip()}")
    if previous_version_context and previous_version_context.strip():
        extra_lines.append(
            "Internal Iteration Context (do NOT mention or quote this note as user instructions in the notebook):\n"
            "Try to meaningfully improve upon the previous version by refining feature engineering, preprocessing, "
            "validation strategy, model selection/tuning, or diagnostics—while keeping the code clean and runnable.\n"
            f"{previous_version_context.strip()}"
        )
    prompt = f"{prompt}\n\n" + "\n\n".join(extra_lines)

    return prompt


NOTEBOOK_SECTIONS = NOTEBOOK_SECTIONS_TEMPLATES["default"]
NOTEBOOK_GENERATION_PROMPT = PROBLEM_PROMPTS["default"]

PROBLEM_PROMPTS["audio"] = """You are a senior audio & speech ML engineer.

Generate a runnable PyTorch / torchaudio notebook for the uploaded audio dataset.
Prefer pretrained transfer learning (Whisper for ASR, AST/Wav2Vec2 for classification) or Log-Mel Spectrogram + ResNet18/ConvNeXt baseline with SpecAugment, torch.amp mixed precision, early stopping, and ONNX export.

Machine Learning Knowledge:
{context}

Dataset Information:
{dataset_info}

Dataset filename: {file_name}

Return ONLY valid JSON with these keys:
{{
"imports": "",
"data_loading": "",
"audio_exploration": "",
"preprocessing": "",
"augmentation": "",
"train_test_split": "",
"model_architecture": "",
"training": "",
"model_saving": "",
"evaluation": "",
"visualization": ""
}}
Rules:
- Return JSON only
- Only Python code inside each field
"""

PROBLEM_PROMPTS["video"] = """You are a senior video & computer vision ML engineer.

Generate a runnable PyTorch notebook for the uploaded video dataset.
Decode sparse clips safely with decord/PyAV/torchvision.io (never load all raw frames into RAM), handle VFR normalization, use pretrained backbones (VideoMAE/TimeSformer/YOLO+ByteTrack), torch.amp mixed precision, gradient accumulation, and export checkpoints.

Machine Learning Knowledge:
{context}

Dataset Information:
{dataset_info}

Dataset filename: {file_name}

Return ONLY valid JSON with these keys:
{{
"imports": "",
"data_loading": "",
"video_exploration": "",
"frame_sampling": "",
"augmentation": "",
"train_test_split": "",
"model_architecture": "",
"training": "",
"model_saving": "",
"evaluation": "",
"visualization": ""
}}
Rules:
- Return JSON only
- Only Python code inside each field
"""

