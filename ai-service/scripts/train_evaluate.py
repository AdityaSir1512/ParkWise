"""Train and chronologically evaluate occupancy regression models."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from xgboost import XGBRegressor

PROJECT_ROOT = Path(__file__).resolve().parents[2]
AI_SERVICE_ROOT = PROJECT_ROOT / "ai-service"
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.ml.features import (  # noqa: E402
    FEATURE_COLUMNS,
    TARGET_COLUMN,
    TARGET_TIME_COLUMN,
    chronological_split,
    clean_observations,
    engineer_features,
)

DEFAULT_DATASET = PROJECT_ROOT / "datasets" / "raw" / "birmingham" / "dataset.csv"
DEFAULT_MODEL_DIR = AI_SERVICE_ROOT / "models"
DATASET_PAGE = "https://archive.ics.uci.edu/dataset/482/parking+birmingham"


def build_models() -> dict[str, Any]:
    return {
        "Linear Regression": LinearRegression(),
        "Random Forest Regressor": RandomForestRegressor(
            n_estimators=160,
            max_depth=16,
            min_samples_leaf=2,
            n_jobs=-1,
            random_state=42,
        ),
        "XGBoost Regressor": XGBRegressor(
            n_estimators=240,
            max_depth=6,
            learning_rate=0.05,
            subsample=0.9,
            colsample_bytree=0.9,
            objective="reg:squarederror",
            n_jobs=-1,
            random_state=42,
            verbosity=0,
        ),
    }


def evaluate(dataset_path: Path = DEFAULT_DATASET, model_dir: Path = DEFAULT_MODEL_DIR) -> dict[str, Any]:
    raw = pd.read_csv(dataset_path)
    observations, cleaning = clean_observations(raw)
    samples = engineer_features(observations)
    train, test, cutoff = chronological_split(samples, test_fraction=0.2)
    x_train = train.loc[:, FEATURE_COLUMNS]
    y_train = train[TARGET_COLUMN]
    x_test = test.loc[:, FEATURE_COLUMNS]
    y_test = test[TARGET_COLUMN]

    metrics: dict[str, dict[str, float]] = {}
    trained_models: dict[str, Any] = {}
    for model_name, model in build_models().items():
        model.fit(x_train, y_train)
        predictions = model.predict(x_test)
        metrics[model_name] = {
            "MAE": float(mean_absolute_error(y_test, predictions)),
            "RMSE": float(np.sqrt(mean_squared_error(y_test, predictions))),
            "R2": float(r2_score(y_test, predictions)),
        }
        trained_models[model_name] = model

    best_model_name = min(metrics, key=lambda name: metrics[name]["RMSE"])
    evaluation = {
        "status": "TRAINED",
        "dataset": {
            "name": "Parking Birmingham",
            "source": DATASET_PAGE,
            "license": "CC BY 4.0",
            "raw_rows": int(len(raw)),
            **cleaning,
            "feature_samples": int(len(samples)),
        },
        "target": "next_observation_occupancy_pct",
        "features": list(FEATURE_COLUMNS),
        "split": {
            "strategy": "chronological",
            "train_fraction": 0.8,
            "cutoff_target_timestamp": pd.Timestamp(cutoff).isoformat(),
            "train_samples": int(len(train)),
            "test_samples": int(len(test)),
            "train_last_target_timestamp": pd.Timestamp(train[TARGET_TIME_COLUMN].max()).isoformat(),
            "test_first_target_timestamp": pd.Timestamp(test[TARGET_TIME_COLUMN].min()).isoformat(),
        },
        "selection_metric": "test RMSE (lower is better)",
        "models": metrics,
        "best_model": {
            "name": best_model_name,
            "metrics": metrics[best_model_name],
        },
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
    }

    model_dir.mkdir(parents=True, exist_ok=True)
    model_path = model_dir / "best_model.joblib"
    metrics_path = model_dir / "evaluation_metrics.json"
    joblib.dump(
        {
            "model": trained_models[best_model_name],
            "model_name": best_model_name,
            "feature_columns": list(FEATURE_COLUMNS),
        },
        model_path,
    )
    metrics_path.write_text(json.dumps(evaluation, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    return evaluation


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--model-dir", type=Path, default=DEFAULT_MODEL_DIR)
    args = parser.parse_args()
    if not args.dataset.is_file():
        parser.error(
            f"Dataset not found at {args.dataset}; run "
            "'python3 ai-service/scripts/download_birmingham.py' first."
        )
    result = evaluate(args.dataset, args.model_dir)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
