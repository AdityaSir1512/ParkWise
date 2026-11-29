# ParkWise Technical Audit

**Audit date:** 2026-11-29
**Project title:** **ParkWise: AI-Based Smart Parking Digital Twin Using Distributed MySQL Database Architecture**

This report is grounded in the repository's `README.md`, `DATABASE_DESIGN.md`, `AI_MODEL_CARD.md`, `ai-service/models/evaluation_metrics.json`, SQL schema and seeds, Express and FastAPI route implementations, dependency manifests, tests, and the Docker Compose configuration. Runtime test and container-health statements below are from commands executed during this audit.

## 1. Project Overview & System Architecture

### System summary

ParkWise is a web-only parking management platform. The browser client calls an Express API; the API serves the parking digital twin and coordinates facility-specific reads and writes across three independent MySQL 8.0 databases. Occupancy predictions are delegated to a FastAPI service that loads a persisted model artifact and evaluation metrics.

| Component | Technology and version evidence | Role |
| --- | --- | --- |
| Frontend (`frontend/`) | React **18.3.1**, Vite **5.4.21**, Tailwind CSS **3.4.19**, React Router **6.30.6**, Axios **1.20.0**, Recharts **2.15.4**, `qrcode.react` **4.2.0**. Versions are the currently installed resolutions; `package.json` expresses semver ranges for several packages. | Browser UI for location search/comparison, facility twin and slot states, pricing, reservations and QR tickets, profile/vehicles, forecasts, and administrator views. Vite development server runs separately from Compose. |
| Backend (`backend/`) | Node.js **22.18.0** on the audit host; Docker base image `node:22-alpine`. Installed Express **4.22.3**, `mysql2` **3.24.6**, `jsonwebtoken` **9.0.3**, Zod **3.25.76**, `bcryptjs` **2.4.3**, and `express-rate-limit` **7.5.1**. | Express JSON REST API on port `4000`; validates requests, issues/verifies JWTs, enforces roles, routes queries to node-specific pools, performs distributed aggregation, reservation transactions, pricing, and calls the AI service. |
| AI Service (`ai-service/`) | Docker base image `python:3.12-slim`; package versions are pinned in `requirements.txt`: FastAPI **0.165.0**, Uvicorn **0.54.0**, pandas **3.1.1**, NumPy **2.5.5**, scikit-learn **1.9.1**, XGBoost **3.4.1**, joblib **1.6.0**, and Pydantic **2.14.4**. The audit's local pytest run used Python **3.14.3**. | FastAPI service on port `8000`; loads the saved regression model and metrics, builds the inference feature row, returns occupancy and demand results, and exposes health/metrics endpoints. |
| `mysql-mall` | Docker image tag `mysql:8.0`; database `parkwise_mall`; host port `3307`. | Mall facility data and the canonical user and vehicle registry used by authentication, profiles, and vehicle management. |
| `mysql-hospital` | Docker image tag `mysql:8.0`; database `parkwise_hospital`; host port `3308`. | Hospital facility data, including its locations, parking areas, slots, rates, reservations, history, and predictions. |
| `mysql-university` | Docker image tag `mysql:8.0`; database `parkwise_university`; host port `3309`. | University facility data, including its locations, parking areas, slots, rates, reservations, history, and predictions. |

The MySQL image is tagged `8.0`, not pinned to a patch release. Frontend and backend npm package versions above are the installed versions observed with `npm ls`; their manifests contain version ranges. AI Python requirements are exact pins.

The browser is served at `http://localhost:5173` in the documented development workflow. Docker Compose runs the backend, AI service, and three MySQL nodes; the frontend is started separately. Compose version observed during verification: **v5.6.1**.

### ASCII architecture

```text
  +------------------+
  | Browser / User   |
  +--------+---------+
           | React UI; JSON requests; Bearer JWT
           v
  +---------------------------+
  | Frontend: React + Vite    |
  | Tailwind + Recharts + QR  |
  +-------------+-------------+
                | HTTP / JSON
                v
  +---------------------------+
  | Express REST API :4000    |
  | Auth/RBAC + domain logic  |
  +---+-------------+---------+
      |             |
      | SQL         | HTTP JSON prediction request
      |             v
      |     +-----------------------+      +-----------------------+
      |     | FastAPI AI Service    | ---> | Model artifact +      |
      |     | :8000                 |      | evaluation metrics    |
      |     +-----------------------+      +-----------------------+
      |
      +----> +-------------------+   Mall facility + canonical users/vehicles
      |      | mysql-mall        |
      |      | parkwise_mall     |
      |      +-------------------+
      |
      +----> +-------------------+   Hospital facility data
      |      | mysql-hospital    |
      |      | parkwise_hospital |
      |      +-------------------+
      |
      +----> +---------------------+   University facility data
             | mysql-university    |
             | parkwise_university |
             +---------------------+
```

### End-to-end data flow

1. The React client sends JSON requests to the Express API. Authenticated requests attach a Bearer JWT.
2. Express validates request bodies and query parameters, authenticates the token where required, and checks `PUBLIC`/`ADMIN` role restrictions.
3. Facility-specific requests are routed to the pool selected by `node_key`. Cross-facility aggregation queries the three pools concurrently and combines successful results.
4. For a prediction, Express validates the facility and current occupancy against the facility capacity, then sends facility identity, capacity, occupancy, and target timestamp to FastAPI.
5. FastAPI derives the model features, predicts the next-observation occupancy estimate, and returns predicted occupancy, slot counts, demand level, model name, and measured metrics. Express validates and persists successful prediction results on the relevant facility node.
6. Reservation creation runs on the chosen facility database in a transaction; the API returns a reservation record and QR payload, which the frontend renders as a QR ticket.

## 2. Distributed Database Design (DDBMS)

### Logical and physical partitioning

All three independent MySQL servers are initialized with the same nine-table schema from `database/common/001_schema.sql`. The rows are partitioned by facility domain: `MALL` records reside on `mysql-mall`, `HOSPITAL` records on `mysql-hospital`, and `UNIVERSITY` records on `mysql-university`. This is application-level distribution across separate databases, not MySQL replication or table-level sharding within one server.

`users` and `vehicles` also exist in the common schema on every node, but the application treats the records on `mysql-mall` as canonical and directs account and vehicle operations there. Facility `reservations` are stored on their facility node. User and vehicle IDs in those records are checked against the canonical registry by application logic; no cross-server foreign keys exist. A `node_key` is therefore needed to identify which facility database owns a location, slot, reservation, or prediction ID.

| Table | Columns and exact SQL types | Keys, constraints, and relationships |
| --- | --- | --- |
| `users` | `user_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `name VARCHAR(120) NOT NULL`; `email VARCHAR(255) NOT NULL`; `password_hash VARCHAR(255) NOT NULL`; `phone VARCHAR(30)` nullable; `role ENUM('PUBLIC','ADMIN') NOT NULL DEFAULT 'PUBLIC'`; `created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`; `updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`. | Primary key `user_id`; unique key `uq_users_email(email)`. Canonical operational registry is on `mysql-mall`. |
| `vehicles` | `vehicle_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `user_id BIGINT UNSIGNED NOT NULL`; `vehicle_number VARCHAR(30) NOT NULL`; `vehicle_type ENUM('BIKE','CAR','EV','PREMIUM') NOT NULL`; `created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`. | Primary key `vehicle_id`; unique key `uq_vehicle_number(vehicle_number)`; index `idx_vehicles_user(user_id)`; foreign key `fk_vehicles_user(user_id)` references `users(user_id)` within the local database. Application registry is canonical on `mysql-mall`. |
| `locations` | `location_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `node_key ENUM('MALL','HOSPITAL','UNIVERSITY') NOT NULL`; `name VARCHAR(160) NOT NULL`; `type VARCHAR(50) NOT NULL`; `address VARCHAR(255) NOT NULL`; `city VARCHAR(100) NOT NULL`; `capacity INT UNSIGNED NOT NULL`; `created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`. | Primary key `location_id`; unique key `uq_location_node_name(node_key,name)`. The API's displayed capacity is derived from actual slot rows in areas; stored `capacity` remains metadata used by other operations including prediction input validation. |
| `parking_areas` | `area_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `location_id BIGINT UNSIGNED NOT NULL`; `area_name VARCHAR(120) NOT NULL`; `floor SMALLINT NOT NULL`; `capacity INT UNSIGNED NOT NULL`. | Primary key `area_id`; unique key `uq_area_location_name(location_id,area_name)`; foreign key `fk_areas_location(location_id)` references `locations(location_id)`. |
| `parking_slots` | `slot_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `area_id BIGINT UNSIGNED NOT NULL`; `slot_number VARCHAR(30) NOT NULL`; `vehicle_type ENUM('BIKE','CAR','EV','PREMIUM') NOT NULL`; `status ENUM('AVAILABLE','OCCUPIED','RESERVED','MAINTENANCE') NOT NULL DEFAULT 'AVAILABLE'`; `updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`. | Primary key `slot_id`; unique key `uq_slot_area_number(area_id,slot_number)`; index `idx_slots_area_status(area_id,status)`; foreign key `fk_slots_area(area_id)` references `parking_areas(area_id)`. |
| `parking_rates` | `rate_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `location_id BIGINT UNSIGNED NOT NULL`; `vehicle_type ENUM('BIKE','CAR','EV','PREMIUM') NOT NULL`; `parking_type VARCHAR(40) NOT NULL`; `price_per_hour DECIMAL(8,2) NOT NULL`; `start_time TIME NOT NULL`; `end_time TIME NOT NULL`; `day_type ENUM('WEEKDAY','WEEKEND','ALL') NOT NULL DEFAULT 'ALL'`. | Primary key `rate_id`; unique key `uq_rate_window(location_id,vehicle_type,parking_type,start_time,end_time,day_type)`; foreign key `fk_rates_location(location_id)` references `locations(location_id)`. |
| `reservations` | `reservation_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `reservation_code VARCHAR(40) NOT NULL`; `user_id BIGINT UNSIGNED NOT NULL`; `slot_id BIGINT UNSIGNED NOT NULL`; nullable `vehicle_id BIGINT UNSIGNED`; `start_time DATETIME NOT NULL`; `end_time DATETIME NOT NULL`; `duration_hours DECIMAL(8,2) NOT NULL`; `total_cost DECIMAL(10,2) NOT NULL`; `status ENUM('CONFIRMED','CANCELLED','COMPLETED') NOT NULL DEFAULT 'CONFIRMED'`; `hidden_from_user BOOLEAN NOT NULL DEFAULT FALSE`; `created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`. | Primary key `reservation_id`; unique key `uq_reservation_code(reservation_code)`; indexes `idx_reservation_slot_time(slot_id,start_time,end_time,status)` and `idx_reservation_user_time(user_id,start_time)`; foreign key `fk_reservations_slot(slot_id)` references `parking_slots(slot_id)`. There are intentionally no user/vehicle foreign keys across nodes. |
| `parking_history` | `history_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `location_id BIGINT UNSIGNED NOT NULL`; `` `timestamp` DATETIME NOT NULL ``; `total_slots INT UNSIGNED NOT NULL`; `occupied_slots INT UNSIGNED NOT NULL`; `available_slots INT UNSIGNED NOT NULL`. | Primary key `history_id`; index `idx_history_location_time(location_id,timestamp)`; foreign key `fk_history_location(location_id)` references `locations(location_id)`. |
| `predictions` | `prediction_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT`; `location_id BIGINT UNSIGNED NOT NULL`; `prediction_time DATETIME NOT NULL`; `predicted_occupancy DECIMAL(5,2) NOT NULL`; `predicted_available INT UNSIGNED NOT NULL`; `demand_level ENUM('LOW','MODERATE','HIGH') NOT NULL`; `created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`. | Primary key `prediction_id`; index `idx_predictions_location_time(location_id,prediction_time)`; foreign key `fk_predictions_location(location_id)` references `locations(location_id)`. |

### Aggregation, failure behavior, and transactions

- **Concurrent aggregation:** `DistributedQueryService` and distributed admin/reservation listing code use `Promise.allSettled()` for per-node work. Fulfilled results are retained; rejected node queries do not discard results from healthy nodes.
- **Status contract:** aggregate location and KPI responses return `SUCCESS` when all queried nodes are available and `PARTIAL` otherwise. Per-node state is represented as `ONLINE` or `OFFLINE` in `nodeStatus`; unavailable node values are omitted rather than represented as observed data. This is partial-result resilience, not replica failover: data on an offline node is not fetched from another server.
- **Canonical registry dependency:** other nodes can still be queried when `mysql-mall` is down, but authentication, profile/vehicle work, and reservation user validation depend on the mall registry.
- **Slot concurrency:** `ReservationService.create()` opens a transaction on the selected facility pool, locks the selected slot using `SELECT ... FOR UPDATE`, validates its location/state/type, calculates price, checks for overlapping confirmed reservations with another `FOR UPDATE`, inserts the booking, and commits. Errors trigger rollback and the connection is released. The locked slot row serializes competing booking attempts for that slot.
- **History retention:** user removal from reservation history sets `hidden_from_user`; the reservation row remains available to analytics. Only `CANCELLED` or `COMPLETED` reservations can be hidden from the user list.
- **Initialization:** Compose mounts the shared schema and node-specific seed SQL into MySQL initialization. As documented, initialization scripts run only for empty volumes; existing databases require deliberate migrations.

## 3. AI / Machine Learning Pipeline & Measured Evaluation Results

### Dataset and training process

The model uses the UCI Parking Birmingham dataset (dataset ID `482`, license CC BY 4.0), with historical observations from 2016. Source columns are `SystemCodeNumber`, `Capacity`, `Occupancy`, and `LastUpdated`.

| Dataset/training measure | Recorded value |
| --- | ---: |
| Raw/input observations | 35,717 |
| Invalid or missing observations dropped | 385 |
| Duplicate facility/timestamp observations dropped | 216 |
| Clean observations | 35,116 |
| Sequential feature samples | 35,056 |
| Chronological training samples | 27,962 |
| Chronological test samples | 7,094 |
| Test cutoff target timestamp | `2016-12-02T15:58:52` |

The target is `next_observation_occupancy_pct`: the next recorded occupancy percentage in the same facility sequence. The split is chronological and is not shuffled. The recorded test period begins at `2016-12-02T15:58:52`; the training period's last target is `2016-12-02T15:31:52`.

The model's exact feature vector is:

`hour`, `day`, `day_of_week`, `is_weekend`, `month`, `capacity`, `occupancy_pct`, `lag_occupancy_pct`.

Calendar inputs are derived from the target timestamp. `occupancy_pct` is calculated as current occupancy divided by facility capacity. `lag_occupancy_pct` is the preceding same-facility observation during training; at inference, if it is omitted, the current occupancy percentage is used and the API includes a note.

The training script fits Linear Regression, Random Forest Regressor, and XGBoost Regressor; it selects the model with the lowest held-out test RMSE. The saved model artifact and the metrics JSON are loaded by the FastAPI service. Metrics below are copied from `ai-service/models/evaluation_metrics.json` without rounding.

### Measured held-out test metrics

| Model | MAE | RMSE | R² (`R2` in JSON) |
| --- | ---: | ---: | ---: |
| Linear Regression | 5.121283055315581 | 9.48440591904378 | 0.8730148428066105 |
| Random Forest Regressor | 1.9622718972731146 | 3.7162236328394305 | 0.9805044102726249 |
| XGBoost Regressor | 2.0094333324842752 | 3.5128835534833787 | 0.9825795165679942 |

XGBoost Regressor is recorded as the best model because it has the lowest RMSE. Random Forest Regressor has the lowest MAE in the measured table. MAE and RMSE are occupancy-percentage-point errors; R² is dimensionless. These measurements describe the recorded chronological holdout, not performance guaranteed for ParkWise facilities.

### Inference and demand classification

The Express prediction API obtains the location's name and stored capacity from the selected node, validates `current_occupancy`, then sends the location ID/name, capacity, current occupancy, target timestamp, and optional lag percentage to FastAPI. The model's predicted percentage is clipped to the range from `0` to `100`; predicted occupied slots are rounded to the nearest integer and bounded by capacity. Available slots equal capacity minus predicted occupied slots.

Demand rules in `ai-service/app/api/routes.py` are:

| Predicted occupancy | Demand level |
| --- | --- |
| Less than `50` percent | `LOW` |
| At least `50` and less than `80` percent | `MODERATE` |
| At least `80` percent | `HIGH` |

If model artifacts or evaluation metrics are unavailable, the AI service returns `INSUFFICIENT_DATA` with a message. The Express prediction endpoint forwards this state as a service-unavailable response instead of fabricating an estimate. Malformed or incomplete upstream responses are surfaced as errors.

## 4. Core Functional Modules & REST API Reference

### Core modules

- **Authentication and RBAC:** registration creates `PUBLIC` accounts; login returns a signed JWT. `authenticate` requires a Bearer token and accepts the `PUBLIC` or `ADMIN` role claim. Admin endpoints and slot status changes additionally require `ADMIN`.
- **Software digital twin:** a location is returned with its areas/floors and slots. The four slot states are `AVAILABLE`, `OCCUPIED`, `RESERVED`, and `MAINTENANCE`. The twin represents an active confirmed reservation as `RESERVED` for its time window unless the stored state is `OCCUPIED` or `MAINTENANCE`.
- **Dynamic INR pricing:** quote inputs select node, location, vehicle, start time, and duration. Vehicle defaults are `STANDARD` parking for `BIKE`/`CAR` and `COVERED` for `EV`/`PREMIUM`; rates can vary by time window and `WEEKDAY`, `WEEKEND`, or `ALL` day type. The central Mall seed includes rates from ₹20.00 to ₹80.00 per hour. This is not a universal engine bound: other demo seeds include rates below ₹20.00, and the API/schema validate a positive price rather than a fixed ₹20–₹80 interval.
- **Reservations and QR tickets:** a booking is tied to one node's slot, user, time range, and computed price. The response provides `qr_payload` in the form `parkwise://reservation/<reservation_code>`. Cancellation changes a confirmed reservation to `CANCELLED`; removing terminal reservations from a user's history hides the row but does not delete it or alter capacity.
- **Admin analytics and management:** admin-only analytics provide distributed KPIs and node health, plus occupancy and completed-reservation revenue time series. Admin management exposes CRUD for locations, areas, slots, rates, reservations, and users; the user-detail response also includes registered vehicles.

### Express REST API

Base URL in the documented local setup is `http://localhost:4000`; the API prefix is `/api`. Unless noted otherwise, protected routes require `Authorization: Bearer <JWT>`. The request and response column describes the application contract; routine error responses use JSON such as `{"error":"..."}`. Body validation errors use HTTP `400` with `{"error":"Invalid request","details":[...]}`.

| Method and path | Access | Request | Response |
| --- | --- | --- | --- |
| `POST /api/auth/register` | Public | `{email,password,name?}` or `{email,password,fullName?,phone?}`; `name` or `fullName` required. | HTTP `201`; `{user:{id,name,fullName,email,phone,role:"PUBLIC"},token}`. |
| `POST /api/auth/login` | Public | `{email,password}`. | `{user:{id,name,fullName,email,phone,role},token}`; invalid credentials return `401`. |
| `GET /api/auth/me` | Bearer JWT | No body. | `{user:{user_id,name,email,phone,role,id,fullName}}`. |
| `GET /api/users/profile` | Bearer JWT | No body. | `{user:{user_id,name,email,phone,role,created_at,id,fullName}}`. |
| `PATCH /api/users/profile` | Bearer JWT | At least one of `{name?,fullName?,phone?}`. | `{user:{user_id,name,email,phone,role,id,fullName}}`. |
| `GET /api/vehicles` | Bearer JWT | No body. | `{vehicles:[{vehicle_id,user_id,vehicle_number,vehicle_type,created_at},...]}` for the signed-in user. |
| `GET /api/vehicles/:vehicleId` | Bearer JWT | Path ID. | `{vehicle:{vehicle_id,user_id,vehicle_number,vehicle_type,created_at}}`; owner-scoped. |
| `POST /api/vehicles` | Bearer JWT | `{vehicle_number,vehicle_type}`; type is `BIKE`, `CAR`, `EV`, or `PREMIUM`. | HTTP `201`; `{vehicle:{vehicle_id,user_id,vehicle_number,vehicle_type}}`. |
| `PATCH /api/vehicles/:vehicleId` | Bearer JWT | Non-empty partial `{vehicle_number?,vehicle_type?}`. | `{vehicle:{vehicle_id,user_id,vehicle_number,vehicle_type,created_at}}`; owner-scoped. |
| `DELETE /api/vehicles/:vehicleId` | Bearer JWT | Path ID. | HTTP `204`, no body; owner-scoped. |
| `GET /api/locations` | Public | Optional query `search`, `city`, `type`. | `{status,locations:[{location_id,node_key,name,type,address,city,capacity},...],nodeStatus:{mall,hospital,university}}`; `status` is `SUCCESS` or `PARTIAL`. Displayed `capacity` is counted from actual slot rows. |
| `GET /api/locations/:nodeKey/:locationId` | Public | Node and location path values. | `{node_key,location:{location_id,node_key,name,type,address,city,capacity},areas:[{area_id,location_id,area_name,floor,capacity,slots:[...]},...]}`. |
| `GET /api/parking/overview` | Public | No body. | `{status,totals:{total_capacity,available,occupied,reserved,revenue,confirmed_reservations},nodeStatus,nodes}`; unavailable nodes are marked `OFFLINE`. |
| `GET /api/parking/:nodeKey/:locationId/twin` | Public | Node and location path values. | Same location/areas/slots tree as `GET /api/locations/:nodeKey/:locationId`. |
| `GET /api/slots` | Public | Query `node_key` required; provide `location_id` or `area_id` (at least one is required by service). | `{node_key,slots:[{slot_id,area_id,slot_number,vehicle_type,status,updated_at},...]}`. |
| `PATCH /api/slots/:nodeKey/:slotId/status` | `ADMIN` JWT | `{status}` where status is one of the four twin slot states. | `{slot_id,status}`. |
| `GET /api/rates` | Public | Required query `node_key`, `location_id`; optional `vehicle_type`, `day_type`. | `{node_key,rates:[{rate_id,location_id,vehicle_type,parking_type,price_per_hour,start_time,end_time,day_type},...]}`. |
| `POST /api/rates/estimate` | Public | `{node_key,location_id,vehicle_type,start_time,duration_hours,parking_type?}`. | Quote `{location_id,vehicle_type,parking_type,day_type,price_per_hour,duration_hours,total_cost,rate_id,rate_breakdown:[{rate_id,day_type,price_per_hour,duration_hours,cost},...]}`. |
| `POST /api/reservations` | Bearer JWT | `{node_key,location_id,slot_id,vehicle_id?,start_time,end_time}`. | HTTP `201`; `{reservation:{reservation_id,reservation_code,qr_payload,node_key,slot_id,start_time,end_time,duration_hours,total_cost,status}}`. |
| `GET /api/reservations` | Bearer JWT | No body. | `{status,reservations:[...],nodeStatus}` for the signed-in user; archived rows are omitted. |
| `GET /api/reservations/:nodeKey/code/:reservationCode` | Bearer JWT; `ADMIN` may read any user's record | Node and code path values. | `{reservation:{reservation_id,reservation_code,user_id,slot_id,vehicle_id,start_time,end_time,duration_hours,total_cost,status,slot_number,area_name,location_id,location_name,node_key,qr_payload}}`; non-admin reads are owner-scoped. |
| `GET /api/reservations/:nodeKey/:reservationId` | Bearer JWT; `ADMIN` may read any user's record | Node and reservation path values. | Same reservation detail shape as lookup by code; non-admin reads are owner-scoped. |
| `DELETE /api/reservations/:nodeKey/:reservationId/history` | Bearer JWT | Node and reservation path values. | `{reservation_id,removed_from_history:true}`; only cancelled/completed rows can be hidden, and the row remains stored. |
| `DELETE /api/reservations/:nodeKey/:reservationId` | Bearer JWT; `ADMIN` can cancel any reservation | Node and reservation path values. | `{reservation_id,status:"CANCELLED"}`; only confirmed reservations can be cancelled. |
| `GET /api/predictions/metrics` | Public | No body. | Stored evaluation JSON, or `{status:"INSUFFICIENT_DATA",message}` when unavailable. |
| `POST /api/predictions` | Bearer JWT | `{node_key,location_id,current_occupancy,target_timestamp,lag_occupancy_pct?}`. | Successful response extends AI output with `node_key` and `prediction_id`; fields include `status`, `location_id`, `location_name`, `target_timestamp`, `predicted_occupancy_pct`, `predicted_occupied_slots`, `predicted_available_slots`, `demand_level`, `model_name`, `test_metrics`, and optional `note`. Successful result is HTTP `200`; `INSUFFICIENT_DATA` is returned by Express as HTTP `503`. |
| `GET /api/predictions/:nodeKey/:locationId` | Bearer JWT | Optional query `limit`; service bounds it to `1`–`500` (default `100`). | `{predictions:[{prediction_id,location_id,prediction_time,predicted_occupancy,predicted_available,demand_level,created_at},...]}`. |
| `GET /api/analytics` | `ADMIN` JWT | No body. | Same distributed aggregate metrics shape as `/api/parking/overview`. |
| `GET /api/analytics/nodes` | `ADMIN` JWT | No body. | `{nodeStatus:{mall:"ONLINE" or "OFFLINE",hospital:...,university:...}}`. |
| `GET /api/analytics/occupancy` | `ADMIN` JWT | Required query `node_key`, `location_id`; optional `interval` (`hourly`, `daily`, `weekly`), `from`, `to`. | `{node_key,interval,occupancy:[{period,total_slots,occupied_slots,available_slots},...]}`. |
| `GET /api/analytics/revenue` | `ADMIN` JWT | Required query `node_key`; optional `location_id`, `from`, `to`. | `{node_key,revenue:[{date,revenue,completed_reservations},...]}`; revenue sums completed reservations. |
| `GET /api/admin/kpis` | `ADMIN` JWT | No body. | Same distributed aggregate metrics shape as `/api/analytics`. |
| `GET /api/admin/nodes` | `ADMIN` JWT | No body. | `{nodeStatus:{mall,hospital,university}}`. |
| `GET /api/admin/users/:id` | `ADMIN` JWT | User ID path value. | `{user:{user_id,name,email,phone,role,created_at,vehicles:[{vehicle_id,vehicle_number,vehicle_type,created_at},...]}}`. |
| `GET /api/admin/:resource` | `ADMIN` JWT | Resource is `locations`, `areas`, `slots`, `rates`, `reservations`, or `users`; optional `node_key` for facility resources and reservation filtering. | Facility resources return `{records,node_key?}` and, for all-node reads, `{status,records,nodeStatus}`. Users return `{users}`. Reservations return `{status,reservations,nodeStatus,userLookupStatus}`. |
| `GET /api/admin/:resource/:id` | `ADMIN` JWT | ID path value; facility resources and reservations require query `node_key`. | `{record:{...}}` for facility records; `{reservation:{...}}` for reservations. The user-specific route above returns the profile with vehicles. |
| `POST /api/admin/:resource` | `ADMIN` JWT | `locations`: `{node_key,name,type,address,city,capacity}`; `areas`: `{node_key,location_id,area_name,floor,capacity}`; `slots`: `{node_key,area_id,slot_number,vehicle_type,status?}`; `rates`: `{node_key,location_id,vehicle_type,parking_type,price_per_hour,start_time,end_time,day_type}`; `reservations`: `{node_key,location_id,slot_id,user_id,vehicle_id?,start_time,end_time}`; `users`: `{name,email,password,phone?,role?}`. | HTTP `201`; resource-specific wrapper such as `{location:...}`, `{area:...}`, `{slot:...}`, `{rate:...}`, `{reservation:...}`, or `{user:...}`. |
| `PATCH /api/admin/:resource/:id` | `ADMIN` JWT | Partial writable fields for a facility resource; `{status:"CANCELLED" or "COMPLETED"}` for reservations; user fields may include `name`, `email`, `password`, `phone`, and `role`. Facility resources and reservations require query `node_key`. | Resource updates return `{node_key,id,updated:true}`; user updates return `{user_id,updated:true}`; reservation updates return `{reservation_id,status}`. |
| `DELETE /api/admin/:resource/:id` | `ADMIN` JWT | ID path value; facility resources and reservations require query `node_key`. | HTTP `204` for users/facility records; reservation delete cancels and returns `{reservation_id,status:"CANCELLED"}`. |

### FastAPI service endpoints

The AI service listens on port `8000`. These routes have no JWT dependency in the FastAPI router; the Express `POST /api/predictions` route requires a JWT before proxying inference.

| Method and path | Access | Request | Response |
| --- | --- | --- | --- |
| `GET /health` | Service health; no token | No body. | `{status:"ok",service:"ai-service",model_loaded:boolean,model_status:"READY" or "INSUFFICIENT_DATA"}`. |
| `GET /models/metrics` | No token | No body. | Full evaluation metrics JSON, or `{status:"INSUFFICIENT_DATA",message}`. |
| `POST /predict` | No token at FastAPI layer | `{location_id,location_name,capacity,current_occupancy,target_timestamp,lag_occupancy_pct?}`. `current_occupancy` cannot exceed `capacity`. | Success: `{status:"SUCCESS",location_id,location_name,target_timestamp,predicted_occupancy_pct,predicted_occupied_slots,predicted_available_slots,demand_level,model_name,test_metrics,note?}`. Missing model: `{status:"INSUFFICIENT_DATA",message}`. |

The backend also exposes `GET /health` (outside `/api`), returning `{status:"ok",service:"backend"}`.

## 5. Testing & Verification Evidence

| Layer/check | Command or evidence | Result observed on 2026-11-29 |
| --- | --- | --- |
| AI service tests | `ai-service/.venv/bin/python -m pytest ai-service/` | **11 passed**, `0` failed. Pytest reported Python `3.14.3`. |
| Backend tests | `npm test --prefix backend` (`node --test`) | **18 passed**, `0` failed. The suite includes authentication/RBAC, reservation locking/history, prediction behavior, capacity aggregation, and a simulated partial-node failure. |
| Frontend tests | `npm test --prefix frontend` (`vitest run`) | **6 passed**, `0` failed across the two frontend test files. |
| Frontend production build | `npm run build --prefix frontend` | Vite production build completed successfully. |
| Docker Compose health state | `docker compose ps` | All five Compose services were reported `Up` and `(healthy)`: `mysql-mall`, `mysql-hospital`, `mysql-university`, `backend`, and `ai-service`. |
| Backend health endpoint | `curl http://localhost:4000/health` | HTTP `200`, `{"status":"ok","service":"backend"}`. |
| AI health endpoint | `curl http://localhost:8000/health` | HTTP `200`, `{"status":"ok","service":"ai-service","model_loaded":true,"model_status":"READY"}`. |
| Failover behavior | Backend `global metrics aggregate healthy nodes and mark failed nodes offline` test | The test simulates a rejected hospital pool query, verifies `PARTIAL`, marks hospital `OFFLINE`, preserves `ONLINE` nodes, and sums only successful-node metrics. This is a service-level simulated failover test. No container was stopped during this audit; a live Docker node-outage scenario was not claimed as tested. |

Compose defines MySQL `mysqladmin ping` health checks, an HTTP health check for FastAPI, and a Node `fetch()` health check for Express. The backend service depends on healthy MySQL and AI services. The health snapshot verifies the configured stack at audit time; it does not prove recovery behavior for a real infrastructure failure.

## 6. Known Limitations & Future Scope

### Known limitations documented by the repository

- The three facility databases are independent and are not replicated. Aggregation can return partial results, but offline-node data is unavailable until that node returns.
- Authentication and the canonical user/vehicle registry depend on `mysql-mall`; this central registry is not replicated across the other nodes.
- The model is trained on historical Birmingham observations from 2016, not on live ParkWise sensor data. Facility behavior and local operating patterns may differ materially from the training data.
- The target is the next recorded source observation, not a guaranteed fixed-horizon forecast for a ParkWise site. The service returns a point estimate, not calibrated uncertainty intervals or a guarantee of available spaces.
- The web UI's time-until-full value is a rough straight-line extrapolation between the current snapshot and one forecast point; it is a UI heuristic, not model output.
- The feature set does not include events, weather, local demand signals, or reservation context. The digital twin's slot states and reservations remain separate from the model's predicted occupancy.
- The seed dataset and facilities are illustrative; the repository describes the demo locations as sample records, not live facility integrations.
- MySQL initialization scripts run only for new volumes. Existing databases need deliberate migration/seed operations when the schema changes.
- Missing model artifacts or metrics produce `INSUFFICIENT_DATA`; this is an explicit unavailable-model state, not a successful forecast.
- The demo seed data does not create an administrator account. Local users can promote a registered account in the Mall database for development; shared deployments need a deliberate identity and access-management process. `.env.example` contains placeholders, not deployment secrets.

### Future scope (proposed, not implemented)

- Collect governed, facility-specific occupancy and reservation outcomes and evaluate models on temporally separated ParkWise data before relying on predictions for operational decisions.
- Explore explicit forecast horizons and calibrated uncertainty intervals; validate horizon definitions against actual facility observation cadence.
- Assess additional features such as events, weather, local demand, and reservation context, with documented data quality and privacy controls.
- Add deliberate, versioned database migrations and operational recovery procedures for existing node volumes.
- Extend integration verification to exercise container-level node outages and recovery in a disposable test environment, in addition to the current mocked-pool failover test.
- Evaluate whether the canonical identity service should remain centralized or gain a documented availability strategy; current authentication and vehicle operations depend on `mysql-mall`.

