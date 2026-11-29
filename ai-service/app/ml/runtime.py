from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib

MODEL_DIR = Path(__file__).resolve().parents[2] / "models"


@dataclass(frozen=True)
class RuntimeArtifacts:
    model: Any
    model_name: str
    feature_columns: tuple[str, ...]
    metrics: dict[str, Any]


def load_artifacts(model_dir: Path | None = None) -> RuntimeArtifacts | None:
    model_dir = model_dir or MODEL_DIR
    model_path = model_dir / "best_model.joblib"
    metrics_path = model_dir / "evaluation_metrics.json"
    if not model_path.is_file() or not metrics_path.is_file():
        return None

    model_document = joblib.load(model_path)
    with metrics_path.open(encoding="utf-8") as handle:
        metrics = json.load(handle)
    if not isinstance(model_document, dict) or not isinstance(metrics, dict):
        raise ValueError("Model artifact and evaluation metrics must contain JSON-compatible objects")
    if not metrics.get("best_model", {}).get("metrics"):
        raise ValueError("Evaluation metrics are missing the selected model's test metrics")
    return RuntimeArtifacts(
        model=model_document["model"],
        model_name=model_document["model_name"],
        feature_columns=tuple(model_document["feature_columns"]),
        metrics=metrics,
    )
