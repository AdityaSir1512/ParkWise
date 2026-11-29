from __future__ import annotations

from datetime import datetime

import pandas as pd

REQUIRED_COLUMNS = ("SystemCodeNumber", "Capacity", "Occupancy", "LastUpdated")
FEATURE_COLUMNS = (
    "hour",
    "day",
    "day_of_week",
    "is_weekend",
    "month",
    "capacity",
    "occupancy_pct",
    "lag_occupancy_pct",
)
TARGET_COLUMN = "target_occupancy_pct"
TARGET_TIME_COLUMN = "target_timestamp"


def clean_observations(raw: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, int]]:
    missing_columns = sorted(set(REQUIRED_COLUMNS) - set(raw.columns))
    if missing_columns:
        raise ValueError(f"Dataset is missing required columns: {', '.join(missing_columns)}")

    frame = raw.loc[:, list(REQUIRED_COLUMNS)].copy()
    initial_rows = len(frame)
    frame["SystemCodeNumber"] = frame["SystemCodeNumber"].astype("string").str.strip()
    frame["Capacity"] = pd.to_numeric(frame["Capacity"], errors="coerce")
    frame["Occupancy"] = pd.to_numeric(frame["Occupancy"], errors="coerce")
    frame["LastUpdated"] = pd.to_datetime(frame["LastUpdated"], errors="coerce", format="mixed")

    valid = (
        frame["SystemCodeNumber"].notna()
        & frame["SystemCodeNumber"].ne("")
        & frame["Capacity"].notna()
        & frame["Occupancy"].notna()
        & frame["LastUpdated"].notna()
        & frame["Capacity"].gt(0)
        & frame["Occupancy"].ge(0)
        & frame["Occupancy"].le(frame["Capacity"])
    )
    frame = frame.loc[valid].copy()
    rows_after_validation = len(frame)
    frame = frame.drop_duplicates(["SystemCodeNumber", "LastUpdated"], keep="last")
    frame = frame.sort_values(["LastUpdated", "SystemCodeNumber"], kind="mergesort").reset_index(drop=True)
    frame["occupancy_pct"] = frame["Occupancy"] / frame["Capacity"] * 100.0
    return frame, {
        "input_rows": initial_rows,
        "invalid_or_missing_rows_dropped": initial_rows - rows_after_validation,
        "duplicate_observations_dropped": rows_after_validation - len(frame),
        "clean_rows": len(frame),
    }


def engineer_features(observations: pd.DataFrame) -> pd.DataFrame:
    required = {"SystemCodeNumber", "Capacity", "Occupancy", "LastUpdated", "occupancy_pct"}
    missing = sorted(required - set(observations.columns))
    if missing:
        raise ValueError(f"Cleaned observations are missing columns: {', '.join(missing)}")

    frame = observations.sort_values(
        ["SystemCodeNumber", "LastUpdated"], kind="mergesort"
    ).copy()
    grouped = frame.groupby("SystemCodeNumber", sort=False)
    frame["lag_occupancy_pct"] = grouped["occupancy_pct"].shift(1)
    frame[TARGET_COLUMN] = grouped["occupancy_pct"].shift(-1)
    frame[TARGET_TIME_COLUMN] = grouped["LastUpdated"].shift(-1)

    target_times = pd.to_datetime(frame[TARGET_TIME_COLUMN])
    frame["hour"] = target_times.dt.hour
    frame["day"] = target_times.dt.day
    frame["day_of_week"] = target_times.dt.day_of_week
    frame["is_weekend"] = target_times.dt.day_of_week.ge(5).astype("int8")
    frame["month"] = target_times.dt.month
    frame["capacity"] = frame["Capacity"]
    frame = frame.dropna(subset=[*FEATURE_COLUMNS, TARGET_COLUMN, TARGET_TIME_COLUMN])
    if frame.empty:
        raise ValueError("Not enough valid sequential observations to create lag and next-step targets")
    return frame.reset_index(drop=True)


def chronological_split(
    samples: pd.DataFrame,
    test_fraction: float = 0.2,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Timestamp]:
    if not 0 < test_fraction < 1:
        raise ValueError("test_fraction must be between 0 and 1")
    if TARGET_TIME_COLUMN not in samples:
        raise ValueError(f"Samples must include {TARGET_TIME_COLUMN!r}")

    timestamps = pd.to_datetime(samples[TARGET_TIME_COLUMN]).dropna().drop_duplicates().sort_values()
    if len(timestamps) < 2:
        raise ValueError("At least two distinct target timestamps are required for a chronological split")
    split_index = int(len(timestamps) * (1 - test_fraction))
    split_index = min(max(split_index, 1), len(timestamps) - 1)
    cutoff = pd.Timestamp(timestamps.iloc[split_index])
    target_times = pd.to_datetime(samples[TARGET_TIME_COLUMN])
    train = samples.loc[target_times < cutoff].copy()
    test = samples.loc[target_times >= cutoff].copy()
    if train.empty or test.empty:
        raise ValueError("Chronological split produced an empty train or test set")
    return train, test, cutoff


def prediction_feature_row(
    target_timestamp: datetime,
    capacity: int,
    current_occupancy: int,
    lag_occupancy_pct: float,
) -> pd.DataFrame:
    occupancy_pct = current_occupancy / capacity * 100.0
    return pd.DataFrame(
        [
            {
                "hour": target_timestamp.hour,
                "day": target_timestamp.day,
                "day_of_week": target_timestamp.weekday(),
                "is_weekend": int(target_timestamp.weekday() >= 5),
                "month": target_timestamp.month,
                "capacity": capacity,
                "occupancy_pct": occupancy_pct,
                "lag_occupancy_pct": lag_occupancy_pct,
            }
        ],
        columns=FEATURE_COLUMNS,
    )
