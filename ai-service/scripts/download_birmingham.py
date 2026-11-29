"""Download and validate UCI's Parking Birmingham dataset."""

from __future__ import annotations

import argparse
import io
import json
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pandas as pd
import requests

UCI_DATASET_ID = 482
UCI_PAGE_URL = "https://archive.ics.uci.edu/dataset/482/parking+birmingham"
UCI_ZIP_URL = "https://archive.ics.uci.edu/static/public/482/parking+birmingham.zip"
EXPECTED_ROWS = 35_717
REQUIRED_COLUMNS = ("SystemCodeNumber", "Capacity", "Occupancy", "LastUpdated")
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "datasets" / "raw" / "birmingham"


def _dataset_from_zip(content: bytes) -> pd.DataFrame:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        csv_names = [name for name in archive.namelist() if Path(name).name.lower() == "dataset.csv"]
        if len(csv_names) != 1:
            raise ValueError(f"Expected one dataset.csv in the UCI archive; found {len(csv_names)}")
        with archive.open(csv_names[0]) as csv_file:
            return pd.read_csv(csv_file)


def _dataset_from_ucimlrepo() -> pd.DataFrame:
    from ucimlrepo import fetch_ucirepo

    dataset = fetch_ucirepo(id=UCI_DATASET_ID)
    original = getattr(dataset.data, "original", None)
    if original is not None and not original.empty:
        return original.copy()
    features = dataset.data.features
    targets = dataset.data.targets
    if features is None or targets is None:
        raise ValueError("ucimlrepo did not return both dataset features and target columns")
    return pd.concat([features, targets], axis=1)


def validate_dataset(frame: pd.DataFrame) -> dict[str, Any]:
    missing_columns = sorted(set(REQUIRED_COLUMNS) - set(frame.columns))
    if missing_columns:
        raise ValueError(f"UCI dataset is missing required columns: {', '.join(missing_columns)}")
    if frame.empty:
        raise ValueError("UCI dataset contains no rows")
    if len(frame) != EXPECTED_ROWS:
        raise ValueError(
            f"UCI dataset row-count mismatch: expected {EXPECTED_ROWS}, received {len(frame)}"
        )
    return {
        "row_count": int(len(frame)),
        "expected_row_count": EXPECTED_ROWS,
        "row_count_verified": True,
        "columns": list(frame.columns),
        "required_columns": list(REQUIRED_COLUMNS),
        "missing_values": {column: int(frame[column].isna().sum()) for column in REQUIRED_COLUMNS},
    }


def download(output_dir: Path = DEFAULT_OUTPUT_DIR) -> dict[str, Any]:
    output_dir.mkdir(parents=True, exist_ok=True)
    errors: list[str] = []
    try:
        response = requests.get(UCI_ZIP_URL, timeout=60)
        response.raise_for_status()
        frame = _dataset_from_zip(response.content)
        source = UCI_ZIP_URL
    except (requests.RequestException, zipfile.BadZipFile, ValueError, OSError) as error:
        errors.append(f"Direct UCI archive download failed: {error}")
        try:
            frame = _dataset_from_ucimlrepo()
            source = f"ucimlrepo.fetch_ucirepo(id={UCI_DATASET_ID})"
        except Exception as fallback_error:
            errors.append(f"ucimlrepo fallback failed: {fallback_error}")
            destination = output_dir / "dataset.csv"
            raise RuntimeError(
                "\n".join(errors)
                + f"\nDownload {UCI_ZIP_URL} manually, extract dataset.csv, and save it to {destination}."
            ) from fallback_error

    validation = validate_dataset(frame)
    dataset_path = output_dir / "dataset.csv"
    frame.to_csv(dataset_path, index=False)
    manifest = {
        "dataset": "Parking Birmingham",
        "uci_dataset_id": UCI_DATASET_ID,
        "uci_page": UCI_PAGE_URL,
        "source": source,
        "license": "CC BY 4.0",
        "downloaded_at": datetime.now(timezone.utc).isoformat(),
        "file": str(dataset_path),
        **validation,
    }
    (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()
    try:
        manifest = download(args.output_dir)
    except (RuntimeError, ValueError) as error:
        print(error, file=sys.stderr)
        raise SystemExit(1) from error
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
