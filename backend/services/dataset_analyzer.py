import asyncio
from concurrent.futures import ThreadPoolExecutor
import gc
from pathlib import Path

import openpyxl
import pandas as pd

from utils.storage import download_s3_to_tempfile, is_s3_path

_executor = ThreadPoolExecutor(max_workers=2)
MAX_SAMPLE_ROWS = 5000
MAX_ANALYSIS_ROWS = 50000
ROW_COUNT_CHUNK_SIZE = 1024 * 1024  # 1 MiB


def _count_csv_rows(path: str) -> int:
    """Count CSV data rows in constant O(1 MiB) memory."""
    newline_count = 0
    saw_bytes = False
    last_byte = b""

    with open(path, "rb") as file_obj:
        while chunk := file_obj.read(ROW_COUNT_CHUNK_SIZE):
            saw_bytes = True
            newline_count += chunk.count(b"\n")
            last_byte = chunk[-1:]

    if not saw_bytes:
        return 0

    total_lines = newline_count + (0 if last_byte == b"\n" else 1)
    return max(0, total_lines - 1)


def _compute_csv_missing_values(path: str, columns: list[str]) -> dict[str, int]:
    """Accumulate missing value counts in bounded chunks without holding the full CSV in RAM."""
    missing_counts = {str(col): 0 for col in columns}
    rows_scanned = 0

    for chunk in pd.read_csv(path, chunksize=MAX_SAMPLE_ROWS, low_memory=True):
        chunk_nulls = chunk.isnull().sum().to_dict()
        for col, count in chunk_nulls.items():
            key = str(col)
            if key in missing_counts:
                missing_counts[key] += int(count)
        rows_scanned += len(chunk)
        del chunk
        if rows_scanned >= MAX_ANALYSIS_ROWS:
            break

    return missing_counts


def _analyze_xlsx_streaming(path: str) -> tuple[pd.DataFrame, int, dict[str, int]]:
    """Stream .xlsx rows with openpyxl read_only=True so large workbooks don't load into RAM."""
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook.active
        row_iter = sheet.iter_rows(values_only=True)

        header_row = next(row_iter, None)
        if header_row is None:
            return pd.DataFrame(), 0, {}

        columns = [
            str(cell) if cell is not None and str(cell).strip() else f"column_{idx}"
            for idx, cell in enumerate(header_row)
        ]
        num_cols = len(columns)
        sample_rows: list[tuple] = []
        missing_counts = {col: 0 for col in columns}
        total_rows = 0

        for row in row_iter:
            total_rows += 1
            if total_rows <= MAX_SAMPLE_ROWS:
                normalized = tuple(row[i] if i < len(row) else None for i in range(num_cols))
                sample_rows.append(normalized)
            if total_rows <= MAX_ANALYSIS_ROWS:
                for i, col in enumerate(columns):
                    val = row[i] if i < len(row) else None
                    if val is None or (isinstance(val, str) and val == ""):
                        missing_counts[col] += 1

        dataframe = pd.DataFrame(sample_rows, columns=columns)
        return dataframe, total_rows, missing_counts
    finally:
        workbook.close()


def _sanitize_sample_rows(dataframe: pd.DataFrame) -> list[dict]:
    """Convert sample rows to JSON-serializable primitives (handles NaN/NaT/Timestamps)."""
    head_df = dataframe.head(15).copy()
    head_df = head_df.astype(object).where(pd.notnull(head_df), None)
    records = head_df.to_dict(orient="records")
    sanitized: list[dict] = []
    for row in records:
        clean_row = {}
        for k, v in row.items():
            if hasattr(v, "isoformat"):
                clean_row[str(k)] = v.isoformat()
            elif isinstance(v, (str, int, float, bool)) or v is None:
                clean_row[str(k)] = v
            else:
                clean_row[str(k)] = str(v)
        sanitized.append(clean_row)
    return sanitized


class DatasetAnalyzer:
    @staticmethod
    def analyze(path: str) -> dict:
        if is_s3_path(path):
            suffix = Path(path).suffix.lower() or ".csv"
            with download_s3_to_tempfile(path, suffix=suffix) as temp_path:
                return DatasetAnalyzer._analyze_local(temp_path)
        return DatasetAnalyzer._analyze_local(path)

    @staticmethod
    def _analyze_local(path: str) -> dict:
        suffix = Path(path).suffix.lower()
        dataframe: pd.DataFrame | None = None

        try:
            if suffix == ".csv":
                total_rows = _count_csv_rows(path)
                dataframe = pd.read_csv(path, nrows=MAX_SAMPLE_ROWS, low_memory=True)
                column_names = [str(c) for c in dataframe.columns]
                if total_rows > MAX_SAMPLE_ROWS:
                    missing_values = _compute_csv_missing_values(path, column_names)
                else:
                    missing_values = {str(k): int(v) for k, v in dataframe.isnull().sum().to_dict().items()}
            elif suffix in {".xlsx", ".xlsm"}:
                dataframe, total_rows, missing_values = _analyze_xlsx_streaming(path)
                column_names = [str(c) for c in dataframe.columns]
            else:
                dataframe = pd.read_excel(path, nrows=MAX_SAMPLE_ROWS)
                total_rows = int(dataframe.shape[0])
                column_names = [str(c) for c in dataframe.columns]
                missing_values = {str(k): int(v) for k, v in dataframe.isnull().sum().to_dict().items()}

            dataset_info = {
                "rows": int(total_rows),
                "columns": int(dataframe.shape[1]),
                "column_names": column_names,
                "column_types": {str(k): str(v) for k, v in dataframe.dtypes.to_dict().items()},
                "missing_values": missing_values,
                "sample_rows": _sanitize_sample_rows(dataframe),
            }

            dataset_info["problem_type"] = detect_problem_type(dataframe)
            dataset_info["domain"] = detect_domain(dataframe)
            dataset_info["complexity"] = detect_complexity(dataframe, total_rows)

            return dataset_info
        finally:
            del dataframe
            gc.collect()


async def analyze_dataset_async(path: str) -> dict:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(_executor, DatasetAnalyzer.analyze, path)


def detect_problem_type(df: pd.DataFrame) -> str:
    if df.empty or len(df.columns) == 0:
        return "classification"

    sample = df.head(1000)
    target = sample.columns[-1]
    target_dtype = sample[target].dtype
    n_unique = sample[target].nunique()

    if target_dtype == "object" or str(target_dtype) in {"str", "string"}:
        avg_text_length = sample[target].dropna().astype(str).str.len().mean()
        if pd.notna(avg_text_length) and avg_text_length > 100:
            return "text_generation"
        return "classification"

    if pd.api.types.is_datetime64_any_dtype(sample[target]):
        return "time_series_forecasting"

    if n_unique < 20:
        return "classification"

    return "regression"


def detect_domain(df: pd.DataFrame) -> str:
    columns = " ".join(str(c) for c in df.columns).lower()
    n_samples = len(df)
    n_features = len(df.columns)

    if any(word in columns for word in ["image", "pixel", "img", "path", "url"]):
        return "computer_vision"

    if any(word in columns for word in ["date", "timestamp", "datetime", "year", "month", "day", "hour", "minute"]):
        return "time_series"

    if any(word in columns for word in ["text", "review", "comment", "description", "content", "article", "body", "title", "message"]):
        return "nlp"

    if n_samples > 50000 and n_features > 100:
        return "deep_learning"

    sample = df.head(500)
    text_columns = 0
    for col in sample.columns:
        if sample[col].dtype == "object" or str(sample[col].dtype) in {"str", "string"}:
            mean_len = sample[col].dropna().astype(str).str.len().mean()
            if pd.notna(mean_len) and mean_len > 50:
                text_columns += 1
    if text_columns > 0:
        return "nlp"

    return "tabular"


def detect_complexity(df: pd.DataFrame, total_rows: int | None = None) -> str:
    n_samples = total_rows if total_rows is not None else len(df)

    if n_samples > 100000:
        return "large"
    if n_samples > 10000:
        return "medium"
    return "small"


def analyze_dataset_file(path: str) -> dict:
    return DatasetAnalyzer.analyze(path)
