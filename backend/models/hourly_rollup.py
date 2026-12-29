from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Index, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from db.base import Base


class HourlyUsageRollup(Base):
    """Precomputed hourly aggregates for fast O(24) admin KPI & chart reads."""

    __tablename__ = "hourly_usage_rollups"
    __table_args__ = (Index("ix_hourly_usage_rollups_bucket_hour", "bucket_hour"),)

    bucket_hour: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    total_tokens: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    total_requests: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    active_users: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
