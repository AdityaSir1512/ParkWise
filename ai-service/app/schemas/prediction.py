from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    location_id: int = Field(gt=0)
    location_name: str = Field(min_length=1, max_length=160)
    capacity: int = Field(gt=0)
    current_occupancy: int = Field(ge=0)
    target_timestamp: datetime
    lag_occupancy_pct: float | None = Field(default=None, ge=0, le=100)

    @model_validator(mode="after")
    def validate_occupancy_capacity(self) -> "PredictionRequest":
        if self.current_occupancy > self.capacity:
            raise ValueError("current_occupancy cannot exceed capacity")
        return self
