# Parking occupancy dataset

ParkWise's forecasting pipeline uses the [Parking Birmingham dataset](https://archive.ics.uci.edu/dataset/482/parking+birmingham) from the UCI Machine Learning Repository (dataset ID 482). UCI documents 35,717 measurements and the columns `SystemCodeNumber`, `Capacity`, `Occupancy`, and `LastUpdated`. The dataset is licensed CC BY 4.0; cite Stolfi (2017), DOI [10.24432/C51K5Z](https://doi.org/10.24432/C51K5Z).

Download and verify the official archive:

```bash
# macOS only: XGBoost requires the OpenMP runtime
brew install libomp
python3 -m venv ai-service/.venv
ai-service/.venv/bin/python -m pip install -r ai-service/requirements-test.txt
cd ai-service
.venv/bin/python scripts/download_birmingham.py
```

The script writes `datasets/raw/birmingham/dataset.csv` and `manifest.json`. Raw data is excluded from Git. If both the official UCI archive and `ucimlrepo` fallback are unavailable, download `dataset.csv` from the UCI page and place it at that path before training.

Train and chronologically evaluate the three regression models:

```bash
cd ai-service
.venv/bin/python scripts/train_evaluate.py
```

The pipeline drops invalid/missing required observations and duplicate facility/timestamp rows, engineers time, occupancy, and same-facility lag features, then predicts each facility's next recorded occupancy percentage. It uses the first 80% of target timestamps for training and the final 20% for testing, without shuffling. It writes the selected model to `ai-service/models/best_model.joblib` (ignored by Git) and measured MAE, RMSE, R², split details, and provenance to `ai-service/models/evaluation_metrics.json`.

Do not treat the dataset's hourly/facility observations as live sensor data. The API reports `INSUFFICIENT_DATA` until a model has actually been trained and its evaluation metrics are available.
