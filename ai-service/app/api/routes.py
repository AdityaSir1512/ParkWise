from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import APIRouter, HTTPException, Request

from app.ml.features import prediction_feature_row
from app.ml.runtime import RuntimeArtifacts
from app.schemas.prediction import PredictionRequest

router = APIRouter()


def demand_level_for(occupancy_pct: float) -> str:
    if occupancy_pct < 50:
        return "LOW"
    if occupancy_pct < 80:
        return "MODERATE"
    return "HIGH"


def _runtime(request: Request) -> RuntimeArtifacts | None:
    return getattr(request.app.state, "runtime", None)


@router.get("/health")
def health(request: Request) -> dict[str, Any]:
    loaded = _runtime(request) is not None
    return {
        "status": "ok",
        "service": "ai-service",
        "model_loaded": loaded,
        "model_status": "READY" if loaded else "INSUFFICIENT_DATA",
    }


@router.get("/models/metrics")
def model_metrics(request: Request) -> dict[str, Any]:
    artifacts = _runtime(request)
    if artifacts is None:
        return {
            "status": "INSUFFICIENT_DATA",
            "message": "Train a model before requesting evaluation metrics.",
        }
    return artifacts.metrics


@router.post("/predict")
def predict(payload: PredictionRequest, request: Request) -> dict[str, Any]:
    artifacts = _runtime(request)
    if artifacts is None:
        return {
            "status": "INSUFFICIENT_DATA",
            "message": "No trained model and evaluation metrics are available.",
        }

    lag_occupancy_pct = payload.lag_occupancy_pct
    lag_was_estimated = lag_occupancy_pct is None
    if lag_occupancy_pct is None:
        lag_occupancy_pct = payload.current_occupancy / payload.capacity * 100

    features = prediction_feature_row(
        target_timestamp=payload.target_timestamp,
        capacity=payload.capacity,
        current_occupancy=payload.current_occupancy,
        lag_occupancy_pct=lag_occupancy_pct,
    )
    try:
        raw_prediction = float(artifacts.model.predict(features[list(artifacts.feature_columns)])[0])
    except (AttributeError, IndexError, TypeError, ValueError) as error:
        raise HTTPException(status_code=500, detail="The loaded model could not produce a prediction") from error
    if not np.isfinite(raw_prediction):
        raise HTTPException(status_code=500, detail="The loaded model returned a non-finite prediction")

    occupancy_pct = float(np.clip(raw_prediction, 0.0, 100.0))
    occupied_slots = int(np.floor(payload.capacity * occupancy_pct / 100.0 + 0.5))
    occupied_slots = min(payload.capacity, max(0, occupied_slots))
    result: dict[str, Any] = {
        "status": "SUCCESS",
        "location_id": payload.location_id,
        "location_name": payload.location_name,
        "target_timestamp": payload.target_timestamp.isoformat(),
        "predicted_occupancy_pct": round(occupancy_pct, 4),
        "predicted_occupied_slots": occupied_slots,
        "predicted_available_slots": payload.capacity - occupied_slots,
        "demand_level": demand_level_for(occupancy_pct),
        "model_name": artifacts.model_name,
        "test_metrics": artifacts.metrics["best_model"]["metrics"],
    }
    if lag_was_estimated:
        result["note"] = "lag_occupancy_pct was not supplied; current occupancy was used as the lag feature."
    return result
