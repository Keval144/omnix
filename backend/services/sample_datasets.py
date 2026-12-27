from dataclasses import dataclass
from pathlib import Path

SAMPLES_DIR = Path(__file__).resolve().parents[1] / "data" / "samples"


@dataclass(frozen=True)
class SampleDatasetMeta:
    id: str
    name: str
    description: str
    file_name: str
    rows: int
    columns: int
    problem_type: str
    target_column: str

    @property
    def file_path(self) -> Path:
        return SAMPLES_DIR / self.file_name

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "file_name": self.file_name,
            "rows": self.rows,
            "columns": self.columns,
            "problem_type": self.problem_type,
            "target_column": self.target_column,
        }


SAMPLE_DATASETS: dict[str, SampleDatasetMeta] = {
    "titanic": SampleDatasetMeta(
        id="titanic",
        name="Titanic Survival",
        description="Passenger demographics and ticket details for binary survival classification.",
        file_name="titanic.csv",
        rows=50,
        columns=9,
        problem_type="classification",
        target_column="Survived",
    ),
    "housing_prices": SampleDatasetMeta(
        id="housing_prices",
        name="Housing Prices",
        description="Residential property attributes for home price regression modeling.",
        file_name="housing_prices.csv",
        rows=40,
        columns=8,
        problem_type="regression",
        target_column="price",
    ),
    "customer_churn": SampleDatasetMeta(
        id="customer_churn",
        name="Customer Churn",
        description="Telecom subscription, billing, and service usage records for churn prediction.",
        file_name="customer_churn.csv",
        rows=40,
        columns=9,
        problem_type="classification",
        target_column="Churn",
    ),
}


def list_sample_datasets() -> list[SampleDatasetMeta]:
    return list(SAMPLE_DATASETS.values())


def get_sample_dataset(sample_id: str) -> SampleDatasetMeta | None:
    return SAMPLE_DATASETS.get(sample_id)
