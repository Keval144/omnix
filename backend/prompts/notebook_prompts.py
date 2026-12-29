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
    "tabular_classification": """You are a senior machine learning engineer specializing in tabular classification.

                                Generate a Kaggle-style classification notebook for tabular data.

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Target variable type: Classification (categorical target)
                                Recommended models: Random Forest, XGBoost, LightGBM, Logistic Regression
                                Evaluation metrics: accuracy, precision, recall, f1-score, roc-auc, confusion matrix

                                Model Saving: Use joblib.dump() or pickle to save the trained model to disk. Include code for saving the model to a file (e.g., 'model.joblib') and loading it back for predictions. Save any important preprocessing objects along with the model.

                                Return ONLY valid JSON with the following structure:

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
                                - Return JSON only
                                - Do not include explanations
                                - Only Python code inside the fields""",

                                    "tabular_regression": """You are a senior machine learning engineer specializing in tabular regression.

                                Generate a Kaggle-style regression notebook for tabular data.

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Target variable type: Regression (continuous target)
                                Recommended models: Random Forest, XGBoost, LightGBM, Ridge, Linear Regression
                                Evaluation metrics: RMSE, MAE, R^2, MAPE

                                Model Saving: Use joblib.dump() or pickle to save the trained model to disk. Include code for saving the model to a file (e.g., 'model.joblib') and loading it back for predictions.

                                Return ONLY valid JSON with the following structure:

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
                                - Return JSON only
                                - Do not include explanations
                                - Only Python code inside the fields""",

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

                                    "deep_learning": """You are a senior deep learning engineer specializing in neural networks with PyTorch.

                                Generate a Kaggle-style deep learning notebook using **PyTorch** (prefer PyTorch over TensorFlow/Keras).

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Problem type: Deep Learning / Neural Network
                                Recommended architectures: PyTorch nn.Module MLP / Residual Tabular Net with BatchNorm/LayerNorm, SiLU/GELU, and Dropout
                                Use AdamW optimizer, CosineAnnealingLR scheduler, torch.amp mixed precision, and appropriate loss functions (CrossEntropyLoss / BCEWithLogitsLoss / SmoothL1Loss)
                                Include early stopping, gradient clipping, best-checkpoint restore, and optional ONNX export (torch.onnx.export)

                                Model Saving: Save model state_dict and preprocessing metadata using torch.save(). Include code for loading the model back for inference.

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
                                - Do not include explanations
                                - Only Python code inside the fields""",

                                    "computer_vision": """You are a senior computer vision engineer specializing in image classification.

                                Generate a Kaggle-style computer vision notebook.

                                Machine Learning Knowledge:
                                {context}

                                Dataset Information:
                                {dataset_info}

                                Dataset filename: {file_name}

                                Problem type: Computer Vision (Image Classification)
                                Recommended approaches: PyTorch transfer learning via timm / torchvision (ConvNeXt, ResNet, EfficientNet, ViT)
                                Use PyTorch Dataset/DataLoader with torchvision.transforms.v2 or Albumentations (prefer PyTorch over TensorFlow/Keras)
                                Include torch.amp mixed precision, cosine LR schedule, confusion matrix, and optional Grad-CAM explainability

                                Model Saving: Save trained model weights and class mapping using torch.save() (plus optional torch.onnx.export). Include code for loading weights for inference.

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
                                - Do not include explanations
                                - Only Python code inside the fields""",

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


def get_section_description(key: str) -> str:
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
    """Format dataset metadata compactly to avoid dumping 15 raw sample rows into the prompt."""
    lines: list[str] = []
    if "rows" in dataset_info:
        lines.append(f"rows: {dataset_info['rows']}")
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
    for key in (
        "modality",
        "problem_type",
        "domain",
        "complexity",
        "asset_count",
        "class_distribution",
        "corrupt_count",
        "duplicate_count",
        "sample_rates",
        "total_duration_s",
        "codecs",
        "estimated_vram_mb",
        "advisor",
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

