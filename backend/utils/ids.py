import os
import time
import uuid


def uuid7() -> uuid.UUID:
    """Generate an RFC 9562 time-ordered UUIDv7 for sequential B-tree inserts."""
    timestamp_ms = time.time_ns() // 1_000_000
    rand_bytes = os.urandom(10)

    rand_a = int.from_bytes(rand_bytes[:2], "big") & 0x0FFF
    rand_b = int.from_bytes(rand_bytes[2:10], "big") & ((1 << 62) - 1)

    value = ((timestamp_ms & ((1 << 48) - 1)) << 80) | (0x7 << 76) | (rand_a << 64) | (0x2 << 62) | rand_b
    return uuid.UUID(int=value)
