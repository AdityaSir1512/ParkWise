# ParkWise

**AI-Based Smart Parking Digital Twin Using Distributed MySQL Database Architecture**

ParkWise is a full-stack parking management platform built around a distributed software digital twin. A React web client calls an Express API, which coordinates three independent MySQL 8.0 facility nodes and a FastAPI machine-learning service for occupancy forecasts.

## Contents

- [Architecture](#architecture)
- [Features](#features)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Train the forecasting model](#train-the-forecasting-model)
- [REST API](#rest-api)
- [Tests and build](#tests-and-build)
- [Documentation](#documentation)
- [Known limitations](#known-limitations)

## Architecture

```mermaid
flowchart LR
  Browser["React + Vite + Tailwind + Recharts"]
  API["Express REST API<br/>JWT authentication"]
  AI["FastAPI forecasting service<br/>scikit-learn + XGBoost"]
  Twin["Digital Twin and pricing services"]
  Mall[("mysql-mall<br/>parkwise_mall")]
  Hospital[("mysql-hospital<br/>parkwise_hospital")]
  University[("mysql-university<br/>parkwise_university")]
  Model["Trained Birmingham model<br/>+ evaluation metrics"]

  Browser -->|"JSON / Bearer JWT"| API
  API --> Twin
  Twin --> Mall
  Twin --> Hospital
  Twin --> University
  API -->|"prediction request"| AI
  AI --> Model
```

The three MySQL nodes share the same nine-table schema, but store independent facility data. The authoritative user and vehicle registry is on `mysql-mall`. Distributed reads use per-node queries and `Promise.allSettled()` so healthy nodes can still return data when another node is unavailable. The UI presents partial results and node health rather than silently treating an offline node as empty.

## Features

- **Public Digital Twin:** Search and compare mall, hospital, and university facilities; inspect live slot states by area and floor.
- **Light and dark themes:** Switch appearance from the navigation bar; the preference is saved in the browser.
- **Polished interface:** Locally bundled parking illustrations and subtle page/card motion enhance the web experience without remote image dependencies; reduced-motion preferences are respected.
- **Helpful site footer:** Responsive links to locations, forecasts, reservations, and account pages, with a clear forecast-availability note.
- **Dynamic INR pricing:** Request a server-calculated quote by node, location, vehicle type, start time, and duration, including a rate breakdown.
- **QR reservations:** Book an available slot, view reservation history and a QR ticket, and cancel a confirmed reservation.
- **AI occupancy prediction:** The `/predictions` page shows training provenance, measured model metrics, live input features, and a current-versus-forecast chart; the UI preserves the explicit `INSUFFICIENT_DATA` result.
- **Distributed node resilience:** Aggregate healthy-node data and report per-node `ONLINE`/`OFFLINE` health.
- **Admin analytics and management:** Review KPIs, node health, occupancy/revenue charts, and measured ML metrics; manage locations, areas, slots, rates, reservations, and users.
- **Account management:** Update a profile and create, update, and remove registered vehicles.

## Technology

| Layer | Technology |
| --- | --- |
| Web client | React 18, Vite, React Router, Tailwind CSS, Axios, Recharts |
| API | Node.js 22, Express, JWT, Zod, mysql2 |
| Databases | Three independent MySQL 8.0 instances |
| Forecast service | Python 3.12, FastAPI, pandas, NumPy, scikit-learn, XGBoost |
| Model data | UCI Parking Birmingham, CC BY 4.0 |
| Local orchestration | Docker Compose |

## Run locally

### Prerequisites

- Docker Engine/Desktop with the Docker Compose plugin.
- Node.js 22 and npm.
- Python 3.12 for local AI-service tests and model training.
- Network access to download the UCI dataset if it is not already present.
- On macOS, install the OpenMP runtime for local XGBoost use: `brew install libomp`.

### Configure the environment

Create a local environment file and replace every placeholder, especially the database passwords and JWT signing secret:

```bash
cp .env.example .env
```

Compose requires `DB_PASSWORD`, `DB_ROOT_PASSWORD`, and `JWT_SECRET`. Keep `.env` private; it is excluded from Git and Docker build contexts. Never commit real credentials.

### Start the services

```bash
docker compose up -d --build
docker compose ps
curl http://localhost:4000/health
curl http://localhost:8000/health
```

Install the JavaScript dependencies and start the frontend in a second terminal:

```bash
npm run install:all
npm run dev --prefix frontend
```

Open <http://localhost:5173>. The API is available at <http://localhost:4000>; the AI service is at <http://localhost:8000>. Compose exposes the MySQL nodes on ports `3307` (mall), `3308` (hospital), and `3309` (university). Database ports are intended for local development only.

The seed data creates sample facilities but does not create an administrator account. Register an account through the app, then promote your own account for local development if you need to use the admin dashboard:

```bash
docker compose exec mysql-mall mysql -u root -p parkwise_mall
```

Enter the local `DB_ROOT_PASSWORD` when prompted, then run this SQL with the email used during registration:

```sql
UPDATE users SET role = 'ADMIN' WHERE email = 'your-email@example.com';
```

This grants admin access only in your local database. Use a proper identity and access-management process for any shared or deployed environment. MySQL initialization scripts run only when the corresponding data volume is first created.

The development data includes a demo mall, hospital, and university in each of Greater Noida, Noida, and Bulandshahr. Each demo facility has a sample parking area, slot grid, and INR rates; these are illustrative records, not live facility integrations.

Stop the services without deleting persistent database volumes:

```bash
docker compose down
```

## Train the forecasting model

The tabular forecasting pipeline uses the UCI [Parking Birmingham dataset](https://archive.ics.uci.edu/dataset/482/parking+birmingham), which contains 35,717 historical facility occupancy observations from 2016 and is licensed CC BY 4.0. The download script verifies the expected row count and required columns.

```bash
python3.12 -m venv ai-service/.venv
ai-service/.venv/bin/python -m pip install -r ai-service/requirements-test.txt
ai-service/.venv/bin/python ai-service/scripts/download_birmingham.py
ai-service/.venv/bin/python ai-service/scripts/train_evaluate.py
```

Training cleans and orders observations, derives temporal and same-facility lag features, uses a chronological 80/20 split, and writes the selected model and evaluation metrics under `ai-service/models/`. Raw data and the generated model binary are excluded from Git. The model card documents the recorded evaluation and limitations.

## REST API

All application endpoints use the `http://localhost:4000/api` base path. Send `Authorization: Bearer <JWT>` for protected routes. The frontend defaults to this base URL; configure `VITE_API_URL` to override it.

| Endpoint | Methods | Access / purpose |
| --- | --- | --- |
| `/auth/register`, `/auth/login`, `/auth/me` | `POST`, `POST`, `GET` | Register, sign in, and read the authenticated user; `/me` requires a token. |
| `/users/profile` | `GET`, `PATCH` | Authenticated profile read/update. |
| `/vehicles`, `/vehicles/:vehicleId` | `GET`, `POST`, `GET`, `PATCH`, `DELETE` | Authenticated vehicle CRUD, scoped to the current user. |
| `/locations` | `GET` | Public distributed search; supports `search`, `city`, and `type` filters. |
| `/locations/:nodeKey/:locationId` | `GET` | Public facility/area/slot tree. |
| `/parking/overview`, `/parking/:nodeKey/:locationId/twin` | `GET` | Aggregated KPIs and facility digital twin. |
| `/slots` | `GET` | Slot query by `node_key` and `location_id` or `area_id`. |
| `/slots/:nodeKey/:slotId/status` | `PATCH` | Admin slot-state update. |
| `/rates` | `GET` | Rates by node/location and optional vehicle/day filters. |
| `/rates/estimate` | `POST` | Server-side dynamic price quote. |
| `/reservations` | `GET`, `POST` | Authenticated reservation list/create. |
| `/reservations/:nodeKey/:reservationId` | `GET`, `DELETE` | Authenticated reservation read/cancel. |
| `/reservations/:nodeKey/:reservationId/history` | `DELETE` | Remove a cancelled or completed reservation from the user's list while retaining its analytics record. |
| `/reservations/:nodeKey/code/:reservationCode` | `GET` | Authenticated reservation lookup by code. |
| `/predictions/metrics` | `GET` | Available model evaluation metrics or `INSUFFICIENT_DATA`. |
| `/predictions` | `POST` | Authenticated occupancy forecast. |
| `/predictions/:nodeKey/:locationId` | `GET` | Authenticated prediction history. |
| `/analytics`, `/analytics/nodes`, `/analytics/occupancy`, `/analytics/revenue` | `GET` | Admin-only global and time-series analytics. |
| `/admin/kpis`, `/admin/nodes` | `GET` | Admin-only KPIs and node health. |
| `/admin/users/:userId` | `GET` | Admin-only profile and registered vehicles for a user. |
| `/admin/:resource`, `/admin/:resource/:id` | `GET`, `POST`, `PATCH`, `DELETE` | Admin CRUD for `locations`, `areas`, `slots`, `rates`, `reservations`, and `users`; facility changes require `node_key`, and reservation lists can be filtered by it. |

The backend health check is `GET /health`; the AI service health check is `GET http://localhost:8000/health`.

## Tests and build

```bash
# Install backend and frontend dependencies once
npm run install:all

# Install Python test dependencies in a virtual environment
python3.12 -m venv ai-service/.venv
ai-service/.venv/bin/python -m pip install -r ai-service/requirements-test.txt

# Run tests and build
ai-service/.venv/bin/python -m pytest ai-service/
npm test --prefix backend
npm test --prefix frontend
npm run build --prefix frontend
```

The backend tests use `node --test`; frontend tests run with Vitest. The Python service tests use pytest.

## Documentation

- [Project map](project.md) — folder/file responsibilities and how the frontend, backend, databases, dataset, and AI service connect.
- [Distributed database design](DATABASE_DESIGN.md) — node partitioning, schema, aggregation, and reservation locking.
- [AI model card](AI_MODEL_CARD.md) — dataset provenance, training pipeline, measured evaluation, and model limitations.
- [Technical audit](report.md) — detailed schema, API contracts, test evidence, and measured model metrics.

## Known limitations

- Distributed nodes are independent databases, not replicated databases. Aggregation is resilient to partial outages, but a node's data is unavailable while it is offline.
- The canonical identity and vehicle registry is on `mysql-mall`; authentication and vehicle operations therefore depend on that node.
- The forecasting model is trained on historical Birmingham data, not on live ParkWise sensor data. Different facilities may have substantial data/domain shift; predictions are estimates rather than guarantees.
- The model predicts the next-observation occupancy target using timestamp and current-occupancy features. It does not provide calibrated uncertainty intervals or a guaranteed fixed-horizon forecast.
- Database initialization seeds apply only to new volumes. Existing databases require an intentional migration or seed operation.
- The project is a development/demo application. Review authentication, secrets management, database exposure, and operational controls before deploying it for real users.
