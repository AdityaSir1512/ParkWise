import asyncio
import json

import httpx
import joblib
import numpy as np
import pytest
from pydantic import ValidationError
from sklearn.dummy import DummyRegressor

from app.api.routes import demand_level_for
from app.main import app
from app.ml import runtime
from app.schemas.prediction import PredictionRequest


def valid_request() -> dict[str, object]:
    return {
        "location_id": 1,
        "location_name": "Test Facility",
        "capacity": 200,
        "current_occupancy": 100,
        "target_timestamp": "2024-01-06T10:00:00",
    }


def request(method: str, path: str, payload: dict[str, object] | None = None) -> httpx.Response:
    async def send() -> httpx.Response:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.request(method, path, json=payload)

    return asyncio.run(send())


def test_prediction_schema_rejects_occupancy_above_capacity() -> None:
    with pytest.raises(ValidationError, match="current_occupancy cannot exceed capacity"):
        PredictionRequest.model_validate({**valid_request(), "current_occupancy": 201})


@pytest.mark.parametrize(
    ("occupancy_pct", "expected"),
    [(49.99, "LOW"), (50.0, "MODERATE"), (79.99, "MODERATE"), (80.0, "HIGH")],
)
def test_demand_level_thresholds(occupancy_pct: float, expected: str) -> None:
    assert demand_level_for(occupancy_pct) == expected


def test_missing_artifact_returns_insufficient_data(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(runtime, "MODEL_DIR", tmp_path)
    monkeypatch.setattr(app.state, "runtime", runtime.load_artifacts())
    assert request("GET", "/health").json()["model_loaded"] is False
    assert request("GET", "/models/metrics").json()["status"] == "INSUFFICIENT_DATA"
    response = request("POST", "/predict", valid_request())

    assert response.status_code == 200
    assert response.json()["status"] == "INSUFFICIENT_DATA"


def test_prediction_returns_slots_demand_and_real_metrics(tmp_path, monkeypatch) -> None:
    model = DummyRegressor(strategy="constant", constant=65.0)
    model.fit(np.zeros((1, 8)), [65.0])
    joblib.dump(
        {
            "model": model,
            "model_name": "Test Regressor",
            "feature_columns": [
                "hour",
                "day",
                "day_of_week",
                "is_weekend",
                "month",
                "capacity",
                "occupancy_pct",
                "lag_occupancy_pct",
            ],
        },
        tmp_path / "best_model.joblib",
    )
    metrics = {
        "status": "TRAINED",
        "best_model": {
            "name": "Test Regressor",
            "metrics": {"MAE": 1.25, "RMSE": 2.5, "R2": 0.9},
        },
    }
    (tmp_path / "evaluation_metrics.json").write_text(json.dumps(metrics), encoding="utf-8")
    monkeypatch.setattr(runtime, "MODEL_DIR", tmp_path)
    monkeypatch.setattr(app.state, "runtime", runtime.load_artifacts())

    response = request("POST", "/predict", valid_request())

    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "SUCCESS"
    assert result["predicted_occupancy_pct"] == 65.0
    assert result["predicted_occupied_slots"] == 130
    assert result["predicted_available_slots"] == 70
    assert result["demand_level"] == "MODERATE"
    assert result["model_name"] == "Test Regressor"
    assert result["test_metrics"] == metrics["best_model"]["metrics"]
