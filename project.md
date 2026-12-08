# ParkWise Project Map

This guide explains what the project's folders and tracked files do, and how the frontend, backend, databases, and AI service connect.

## At a glance

```text
Browser
  └─ frontend/ (React + Vite)
       └─ HTTP/JSON through frontend/src/services/api.js
            └─ backend/ (Express REST API)
                 ├─ database/ connections through mysql2 pools
                 │    ├─ mysql-mall       (parkwise_mall)
                 │    ├─ mysql-hospital   (parkwise_hospital)
                 │    └─ mysql-university (parkwise_university)
                 └─ HTTP request to ai-service/ for forecasts

datasets/raw/birmingham/dataset.csv [downloaded locally; ignored by Git]
  └─ ai-service/scripts/train_evaluate.py
       └─ ai-service/models/best_model.joblib [generated; ignored by Git]
            └─ loaded by the FastAPI AI service when it starts
```

The browser does not connect directly to MySQL. The Express backend owns database connections and calls the AI service. The AI service does not connect to MySQL: it receives forecast inputs from the backend and predicts with a previously trained model.

## How the parts connect

### Application requests

1. `frontend/src/main.jsx` mounts the React app; `frontend/src/App.jsx` defines pages and access-protected routes.
2. Pages use service wrappers under `frontend/src/services/`. Those wrappers use `frontend/src/services/api.js`, which sends requests to `VITE_API_URL` (default `http://localhost:4000/api`) and attaches the saved JWT when available.
3. `backend/src/app.js` mounts the Express routers under `/api`. Routes validate requests and use shared services and MySQL pools.
4. `backend/src/config/distributedDb.js` creates one MySQL connection pool for each facility node. `node_key` determines which facility pool handles a request. Cross-node reads can combine results from all three pools.
5. Docker Compose provides the backend with internal service hostnames (`mysql-mall`, `mysql-hospital`, `mysql-university`) and the AI URL (`http://ai-service:8000`). MySQL uses named volumes to retain data.

### Forecast requests and training data

- **Offline training:** `ai-service/scripts/download_birmingham.py` downloads and validates the UCI Parking Birmingham dataset into `datasets/raw/birmingham/`. `ai-service/scripts/train_evaluate.py` cleans the CSV, builds features, trains and evaluates candidate regressors, and writes the best model plus metrics into `ai-service/models/`.
- **Model serving:** `ai-service/app/main.py` starts FastAPI and loads the model and metrics using `ai-service/app/ml/runtime.py`. The AI Dockerfile copies the `models/` directory into the image.
- **Live forecast:** The prediction page sends a request to the Express API. `backend/src/services/PredictionService.js` gets the selected location's capacity from its MySQL node and sends location, occupancy, and target-time inputs to the AI service. FastAPI builds the feature row and responds with the forecast. On success, the backend saves the forecast in that node's `predictions` table.
- **Important:** Birmingham is training data, not a live feed and not a ParkWise database. ParkWise's current occupancy and capacity are supplied separately at prediction time. The raw dataset and model binary are generated/local files and are excluded from Git; the model metrics JSON is tracked.

## Folder and file reference

### Repository root

| File/folder | Role and connections |
| --- | --- |
| `.dockerignore` | Keeps files out of Docker build contexts; complements the per-service ignore files. |
| `.env.example` | Template for local credentials and service settings, including database connections, JWT, AI URL, frontend origin, and frontend API URL. Copy to `.env` for local configuration; do not commit real secrets. |
| `.gitignore` | Excludes local dependencies, build output, secrets, Python environments/caches, raw datasets, and generated model binaries. |
| `docker-compose.yml` | Starts the three MySQL nodes, backend, and AI service; connects them on the Compose network, mounts SQL initialization files, and defines persistent database volumes and health checks. |
| `package.json` / `package-lock.json` | Root npm scripts and resolved root dependencies. Root scripts install frontend/backend dependencies and start each development process. |
| `README.md` | Main setup, run, API, training, and test instructions. |
| `DATABASE_DESIGN.md` | Distributed database topology, schema purpose, aggregation behavior, and reservation consistency details. |
| `AI_MODEL_CARD.md` | Dataset provenance, model inputs, evaluation metrics, intended use, and limitations. |
| `report.md` | Detailed technical audit and measured test/model evidence. |
| `project.md` | This folder/file map and explanation of how project components are connected. |

### `database/` — schema, migrations, and sample data

| File/folder | Role and connections |
| --- | --- |
| `database/common/001_schema.sql` | Creates the shared tables and constraints used by each facility database. Mounted into each MySQL container during first-time initialization. |
| `database/migrations/001_reservation_history_visibility.sql` | Migration for adding reservation history visibility to existing database volumes; initialization scripts do not automatically update existing volumes. |
| `database/mysql-mall/init/002_seed.sql` | Sample locations, areas, slots, rates, and other demo records for the mall node. |
| `database/mysql-hospital/init/002_seed.sql` | Demo seed records for the hospital node. |
| `database/mysql-university/init/002_seed.sql` | Demo seed records for the university node. |

The three databases have the same schema but independent facility data. The backend treats the mall database as the canonical user and vehicle registry; the facility data remains on its respective node.

### `backend/` — Express API and application logic

| File/folder | Role and connections |
| --- | --- |
| `backend/Dockerfile` | Builds the Node.js API image and starts `src/app.js`. |
| `backend/package.json` / `backend/package-lock.json` | Backend dependencies and scripts for development, production start, and Node tests. |
| `backend/.dockerignore` | Excludes local-only files from the backend Docker build context. |
| `backend/src/app.js` | Express application entry point: configures CORS, JSON parsing, request limiting, health check, API routers, and error responses. Creates the shared services and starts the server. |
| `backend/src/config/distributedDb.js` | Defines node keys and creates MySQL pools from environment variables; exports helpers to validate a node key and select its pool. |
| `backend/src/middleware/auth.js` | Creates JWTs and checks request authentication and role permissions for protected routes. |
| `backend/src/routes/admin.js` | Admin-only endpoints for management operations, KPIs, and node status. |
| `backend/src/routes/analytics.js` | Analytics and time-series endpoints, including occupancy and revenue information. |
| `backend/src/routes/auth.js` | Registration, login, and authenticated identity endpoints; uses the canonical mall user registry. |
| `backend/src/routes/locations.js` | Location search and individual location/facility information endpoints. |
| `backend/src/routes/parking.js` | Parking overview and facility digital-twin endpoints. |
| `backend/src/routes/predictions.js` | Prediction metrics, authenticated prediction submission, and prediction history endpoints. |
| `backend/src/routes/rates.js` | Rate lookup and server-side price estimate endpoints. |
| `backend/src/routes/reservations.js` | Reservation listing, creation, lookup, cancellation, and history endpoints. |
| `backend/src/routes/slots.js` | Slot queries and protected slot-status updates. |
| `backend/src/routes/users.js` | Authenticated profile read/update endpoints. |
| `backend/src/routes/vehicles.js` | Authenticated vehicle list/create/update/delete endpoints. |
| `backend/src/services/index.js` | Constructs and exports shared domain services from the database pools; connects routers to service implementations and the AI service URL. |
| `backend/src/services/DistributedQueryService.js` | Runs and combines cross-node queries, reporting partial availability when a node is offline. |
| `backend/src/services/DigitalTwinService.js` | Builds facility/area/slot views and derives live parking availability from facility data and reservations. |
| `backend/src/services/PricingEngineService.js` | Calculates a quote by matching vehicle, parking, time-window, and day-type rates. |
| `backend/src/services/ReservationService.js` | Creates and manages facility reservations, including transaction/locking logic and canonical user/vehicle checks. |
| `backend/src/services/PredictionService.js` | Reads the chosen location from MySQL, calls FastAPI, validates its response, and stores successful prediction history in MySQL. |
| `backend/src/utils/dateTime.js` | Shared date/time parsing and duration helpers used by pricing, analytics, and reservations. |
| `backend/src/utils/errors.js` | HTTP error type and async route wrapper used to forward failures to the central Express error handler. |
| `backend/tests/api.test.js` | API-level backend tests. |
| `backend/tests/auth.test.js` | Authentication and authorization tests. |
| `backend/tests/services.test.js` | Domain service tests, including database/service behavior. |

### `ai-service/` — FastAPI prediction service and model pipeline

| File/folder | Role and connections |
| --- | --- |
| `ai-service/Dockerfile` | Builds the Python service image, installs dependencies, copies `app/` and `models/`, then starts Uvicorn. |
| `ai-service/.dockerignore` | Excludes local-only files from the AI Docker build context. |
| `ai-service/requirements.txt` | Pinned runtime Python dependencies for FastAPI, data processing, and model inference. |
| `ai-service/requirements-test.txt` | Python test/development dependencies. |
| `ai-service/app/__init__.py` | Marks `app` as a Python package. |
| `ai-service/app/main.py` | Creates the FastAPI application, loads model artifacts at startup, and mounts the API router. |
| `ai-service/app/api/__init__.py` | Marks the API module as a Python package. |
| `ai-service/app/api/routes.py` | Implements health, model metrics, and prediction HTTP endpoints. Applies features and the loaded model to request data. |
| `ai-service/app/ml/__init__.py` | Marks the ML module as a Python package. |
| `ai-service/app/ml/features.py` | Cleans training observations, creates time/occupancy/lag features and next-observation targets, splits data chronologically, and builds an inference row. |
| `ai-service/app/ml/runtime.py` | Loads and validates the saved model artifact and evaluation-metrics JSON for the API process. |
| `ai-service/app/schemas/__init__.py` | Marks the request-schema module as a Python package. |
| `ai-service/app/schemas/prediction.py` | Defines and validates the prediction request fields and occupancy/capacity relationship. |
| `ai-service/scripts/download_birmingham.py` | Downloads the UCI dataset, checks its expected columns and row count, and writes the CSV plus a provenance manifest under `datasets/raw/birmingham/`. |
| `ai-service/scripts/train_evaluate.py` | Trains candidate regression models on the dataset, selects by test RMSE, and writes `best_model.joblib` and `evaluation_metrics.json`. |
| `ai-service/models/.gitkeep` | Keeps the otherwise-empty model-artifact directory in source control. The model binary is generated and Git-ignored. |
| `ai-service/models/evaluation_metrics.json` | Tracked record of dataset provenance, model selection, split details, and measured evaluation metrics served by the AI service. |
| `ai-service/tests/conftest.py` | Pytest setup for importing the service modules in tests. |
| `ai-service/tests/test_api.py` | Tests the prediction API, request validation, model-unavailable behavior, and prediction response. |
| `ai-service/tests/test_features.py` | Tests dataset cleaning, sequential feature creation, and chronological splitting. |

### `datasets/` — training data location

| File/folder | Role and connections |
| --- | --- |
| `datasets/README.md` | Explains dataset provenance, download, training, and where generated data is stored. |
| `datasets/raw/birmingham/dataset.csv` | Downloaded UCI training data at runtime; ignored by Git, so it may not exist in a fresh checkout until downloaded. Used by the AI training script, not directly by the live API. |
| `datasets/raw/birmingham/manifest.json` | Download provenance and validation metadata written by the download script; ignored by Git with the raw dataset. |
| `datasets/processed/` | Reserved for processed/generated data; local generated content is ignored by Git. |

### `frontend/` — React web client

| File/folder | Role and connections |
| --- | --- |
| `frontend/index.html` | Vite HTML entry document containing the React mount element. |
| `frontend/package.json` / `frontend/package-lock.json` | Frontend dependencies and scripts for Vite development, production build, and Vitest tests. |
| `frontend/vite.config.js` | Enables the React plugin and sets the Vite development server port to `5173`. It does not configure a backend proxy; API base URL is configured in `src/services/api.js`. |
| `frontend/postcss.config.js` | Connects PostCSS with Tailwind CSS and Autoprefixer. |
| `frontend/tailwind.config.js` | Tailwind content scanning and theme configuration. |
| `frontend/public/parking-pattern.svg` | Locally served decorative parking pattern. |
| `frontend/public/parking-scene.svg` | Locally served parking-scene illustration. |
| `frontend/src/main.jsx` | Browser entry point: mounts React, enables browser routing, and imports global styles. |
| `frontend/src/App.jsx` | Defines the app shell, lazy-loaded pages, route paths, and protected public/admin route groups. |
| `frontend/src/styles.css` | Global styles and Tailwind layer imports. |
| `frontend/src/auth/AuthContext.jsx` | Holds shared authentication/user state and exposes auth actions/state to components. |
| `frontend/src/auth/ProtectedRoute.jsx` | Restricts routes to authenticated users and required roles. |
| `frontend/src/pages/PublicPages.jsx` | Public and user-facing pages: home, login/register, locations, location twin, reservations, and profile/vehicles. |
| `frontend/src/pages/PredictionPage.jsx` | Prediction UI: gathers facility/current occupancy inputs, requests forecasts/metrics, and displays results and node state. |
| `frontend/src/pages/AdminPages.jsx` | Admin dashboard and resource-management pages for facility records and application data. |
| `frontend/src/services/api.js` | Shared Axios client; sets API base URL and JWT header, and clears stored auth state after unauthorized responses. |
| `frontend/src/services/authService.js` | Calls login, registration, identity, and profile API endpoints. |
| `frontend/src/services/parkingService.js` | Calls location, digital-twin, parking, slot, and rates endpoints. |
| `frontend/src/services/reservationService.js` | Calls reservation create/list/read/cancel/history endpoints. |
| `frontend/src/services/predictionService.js` | Calls prediction, metrics, and related analytics endpoints. |
| `frontend/src/services/adminService.js` | Calls admin KPI, node-health, and resource CRUD endpoints, plus slot-status updates. |
| `frontend/src/utils/forecast.js` | Builds forecast inputs from facility/slot data and estimates time-to-full for UI display. |
| `frontend/src/utils/forecast.test.js` | Tests forecast input and time-to-full helper behavior. |
| `frontend/src/utils/parking.js` | Shared slot-status styling and occupancy-count helpers. |
| `frontend/src/utils/parking.test.js` | Tests parking status and occupancy helpers. |
| `frontend/src/components/common/ConfirmDialog.jsx` | Reusable confirmation dialog for potentially destructive actions. |
| `frontend/src/components/common/EmptyState.jsx` | Reusable empty/no-results display. |
| `frontend/src/components/common/ErrorAlert.jsx` | Reusable error display and API error-message formatting. |
| `frontend/src/components/common/Footer.jsx` | Shared site footer/navigation. |
| `frontend/src/components/common/LoadingSkeleton.jsx` | Reusable loading placeholder. |
| `frontend/src/components/common/Navbar.jsx` | Shared navigation, theme controls, and authentication-aware menu. |
| `frontend/src/components/common/NodeStatusBadge.jsx` | Displays facility database node availability. |
| `frontend/src/components/common/ScrollReveal.jsx` | Small viewport-based reveal animation wrapper. |
| `frontend/src/components/common/Sidebar.jsx` | Navigation for admin sections. |
| `frontend/src/components/common/Toast.jsx` | Toast notification context/provider and hook used for transient feedback. |

## Configuration and running locally

- Start databases and backend services with Docker Compose; the database ports exposed to the host are `3307`, `3308`, and `3309`, while Compose services communicate using their service names.
- Configure local secrets and connection values in `.env` based on `.env.example`. The backend expects the DB credentials and JWT secret; Compose injects internal database/AI hostnames into the backend container.
- Start the frontend separately with `npm run dev --prefix frontend`. Vite serves it at `http://localhost:5173`.
- The frontend API base URL is `VITE_API_URL` (default `http://localhost:4000/api`). The backend AI URL is `AI_SERVICE_URL` (Compose sets it to `http://ai-service:8000`).
- For a fresh dataset/model setup, follow `datasets/README.md` or the training instructions in `README.md`. Predictions return `INSUFFICIENT_DATA` if model artifacts are unavailable.

See [README.md](./README.md) for the full setup and test commands, [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) for database behavior, and [AI_MODEL_CARD.md](./AI_MODEL_CARD.md) for model evaluation and limitations.
