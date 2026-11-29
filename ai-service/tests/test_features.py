import pandas as pd
import pytest

from app.ml.features import (
    FEATURE_COLUMNS,
    TARGET_COLUMN,
    TARGET_TIME_COLUMN,
    chronological_split,
    clean_observations,
    engineer_features,
)


def sample_observations() -> pd.DataFrame:
    return pd.DataFrame(
        [
            ("A", 100, 20, "2024-01-05 09:00:00"),
            ("A", 100, 30, "2024-01-05 10:00:00"),
            ("A", 100, 40, "2024-01-06 09:00:00"),
            ("A", 100, 50, "2024-01-06 10:00:00"),
            ("B", 80, 16, "2024-01-05 09:00:00"),
            ("B", 80, 24, "2024-01-05 10:00:00"),
            ("B", 80, 32, "2024-01-06 09:00:00"),
            ("B", 80, 40, "2024-01-06 10:00:00"),
        ],
        columns=["SystemCodeNumber", "Capacity", "Occupancy", "LastUpdated"],
    )


def test_engineer_features_uses_same_facility_lag_and_next_occupancy() -> None:
    cleaned, _ = clean_observations(sample_observations())
    samples = engineer_features(cleaned)
    first_a = samples.loc[samples["SystemCodeNumber"] == "A"].iloc[0]

    assert first_a["occupancy_pct"] == 30
    assert first_a["lag_occupancy_pct"] == 20
    assert first_a[TARGET_COLUMN] == 40
    assert first_a[TARGET_TIME_COLUMN] == pd.Timestamp("2024-01-06 09:00:00")
    assert list(FEATURE_COLUMNS) == [
        "hour",
        "day",
        "day_of_week",
        "is_weekend",
        "month",
        "capacity",
        "occupancy_pct",
        "lag_occupancy_pct",
    ]
    assert first_a["is_weekend"] == 1


def test_cleaning_drops_missing_invalid_and_duplicate_observations() -> None:
    raw = pd.concat(
        [
            sample_observations(),
            pd.DataFrame(
                [
                    ("A", 100, None, "2024-01-07 09:00:00"),
                    ("A", 100, 101, "2024-01-07 10:00:00"),
                    ("A", 100, 55, "2024-01-06 10:00:00"),
                ],
                columns=["SystemCodeNumber", "Capacity", "Occupancy", "LastUpdated"],
            ),
        ],
        ignore_index=True,
    )

    cleaned, report = clean_observations(raw)

    assert report["invalid_or_missing_rows_dropped"] == 2
    assert report["duplicate_observations_dropped"] == 1
    assert len(cleaned) == 8
    assert (
        cleaned.loc[cleaned["LastUpdated"] == pd.Timestamp("2024-01-06 10:00:00"), "Occupancy"].iloc[0]
        == 55
    )


def test_chronological_split_has_no_timestamp_overlap() -> None:
    cleaned, _ = clean_observations(sample_observations())
    samples = engineer_features(cleaned)
    train, test, cutoff = chronological_split(samples, test_fraction=0.5)

    assert train[TARGET_TIME_COLUMN].max() < cutoff
    assert test[TARGET_TIME_COLUMN].min() >= cutoff
    assert set(train[TARGET_TIME_COLUMN]).isdisjoint(set(test[TARGET_TIME_COLUMN]))


def test_chronological_split_rejects_invalid_fraction() -> None:
    with pytest.raises(ValueError, match="between 0 and 1"):
        chronological_split(pd.DataFrame({TARGET_TIME_COLUMN: pd.date_range("2024-01-01", periods=2)}), 1)
