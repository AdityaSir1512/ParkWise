# ParkWise distributed database design

## Three-node topology

ParkWise runs three independent MySQL 8.0 servers and databases:

| Compose service | Database | Facility node |
| --- | --- | --- |
| `mysql-mall` | `parkwise_mall` | `MALL` |
| `mysql-hospital` | `parkwise_hospital` | `HOSPITAL` |
| `mysql-university` | `parkwise_university` | `UNIVERSITY` |

Each node is initialized with the same schema from `database/common/001_schema.sql` and its own facility seed data. There is no MySQL replication and no cross-node foreign key. Relationships and IDs are local to each node except user and vehicle identity: the backend treats `mysql-mall` as the canonical registry and performs login, registration, profile, and vehicle operations there. The common schema creates the same tables on each server, but application identity/vehicle reads and writes use only the mall node.

The backend's `DistributedQueryService` issues concurrent per-node reads using `Promise.allSettled()`. Fulfilled node results are combined; rejected node results are excluded and their node status is set to `OFFLINE`. `GET /api/locations` returns `{ status, locations, nodeStatus }`; aggregate metrics similarly return partial totals and per-node status. A single facility-node outage therefore does not prevent responses from healthy nodes. This is partial-result resilience, not replicated data or transparent failover: an offline node's facility data is unavailable, and the canonical registry on `mysql-mall` remains a dependency for authentication and vehicles.

The API and MySQL nodes share Compose networking. For local development, the host ports are `3307`, `3308`, and `3309`; production deployments should not expose database ports publicly.

## Tables

The shared schema contains nine tables on every node:

| Table | Purpose and key fields |
| --- | --- |
| `users` | Canonical account registry on `mysql-mall`: `user_id`, name, unique email, password hash, phone, and `PUBLIC`/`ADMIN` role. |
| `vehicles` | Canonical user's vehicles: `vehicle_id`, `user_id`, unique vehicle number, and `BIKE`/`CAR`/`EV`/`PREMIUM` type. References `users` within the mall database. |
| `locations` | Facility identity and node key, name, type, address, city, and total capacity. |
| `parking_areas` | Named floor/area and capacity within a location. References `locations`. |
| `parking_slots` | Slot number, area, supported vehicle type, current `AVAILABLE`/`OCCUPIED`/`RESERVED`/`MAINTENANCE` state, and update timestamp. References `parking_areas`. |
| `parking_rates` | Location-, vehicle-, parking-, time-window-, and day-type-specific INR hourly prices. References `locations`. |
| `reservations` | Reservation code, user/vehicle/slot IDs, start/end, duration, total cost, `CONFIRMED`/`CANCELLED`/`COMPLETED` status, and `hidden_from_user` history visibility. References `parking_slots`; user and vehicle IDs are resolved against the canonical mall registry. |
| `parking_history` | Timestamped total, occupied, and available counts by location for analytics. References `locations`. |
| `predictions` | Forecast timestamp, predicted occupancy/availability, demand level, and creation time by location. References `locations`. |

Within each node, foreign keys preserve facility relationships. There are deliberately no foreign keys from hospital/university reservations to the mall user/vehicle tables: those are separate MySQL servers. See `database/common/001_schema.sql` for exact SQL types, indexes, constraints, and enumerations.

## Reservation consistency and locking

Reservation creation runs in a transaction on the selected facility node. `ReservationService` locks the selected slot row with `SELECT ... FOR UPDATE`, validates the location, maintenance state, and registered vehicle type, obtains the backend pricing quote, checks for overlapping confirmed reservations under lock, inserts the reservation, and commits. Errors roll back the transaction. This serializes competing booking attempts on a slot and prevents overlapping confirmed bookings from both succeeding.

The slot/time and user/time indexes support overlap checks and reservation history. The `reservation_code` unique key prevents duplicate ticket codes. Availability shown in the digital twin also accounts for confirmed reservations that overlap the current time window. Users can remove only cancelled or completed reservations from their own history; `hidden_from_user` hides those rows from the user's list while retaining them for admin analytics. The archive action does not change slot capacity or status; cancelled and completed reservations do not block slot availability.

## Aggregation and failure behavior

The backend uses `NODE_KEYS` to target the three pools and `Promise.allSettled()` so an individual query failure is represented as an offline node rather than rejecting the entire aggregate:

- Location search returns rows from successful nodes plus a `nodeStatus` map and a `SUCCESS` or `PARTIAL` status.
- Global metrics aggregate successful-node values and expose node-level metrics/status. Total capacity is counted from `parking_slots`, so admin slot additions/deletions are reflected in the KPI; failed-node totals are omitted rather than represented as real observations.
- `GET /api/locations` reports each location's `capacity` as the number of rows in its areas' `parking_slots`, keeping comparison cards aligned with actual slot CRUD rather than stale declared capacity metadata.
- Admin node health probes each database independently.
- Reservation listings use the same partial-result approach across nodes.

Queries that need one specific location or reservation are routed to its explicit `node_key`; partial aggregation does not relocate records between servers. If `mysql-mall` is down, health and reads from other nodes can still be returned, but authentication, user/vehicle operations, and reservation creation's canonical-user validation cannot complete.

## Configuration and persistence

Docker Compose creates a named persistent volume for each MySQL server. Schema and seed scripts in `/docker-entrypoint-initdb.d` run only for an empty database volume. Updating an initialization SQL file does not migrate an existing volume; apply a deliberate migration when changing schemas. Compose's database passwords and the backend JWT secret come from the ignored local `.env` file.

Existing volumes created before reservation-history removal need the one-time schema change in `database/migrations/001_reservation_history_visibility.sql` applied to each of the three databases. Fresh volumes already include the column in the common schema.
