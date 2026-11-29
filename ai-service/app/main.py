from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI

from app.api.routes import router
from app.ml.runtime import load_artifacts


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    application.state.runtime = load_artifacts()
    yield


app = FastAPI(title="ParkWise Occupancy Prediction Service", version="1.0.0", lifespan=lifespan)
app.state.runtime = None
app.include_router(router)
