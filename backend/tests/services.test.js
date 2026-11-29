import test from 'node:test';
import assert from 'node:assert/strict';

import { DistributedQueryService } from '../src/services/DistributedQueryService.js';
import { PricingEngineService } from '../src/services/PricingEngineService.js';
import { PredictionService } from '../src/services/PredictionService.js';
import { ReservationService } from '../src/services/ReservationService.js';

test('pricing calculates each time-window segment for a weekday booking', async () => {
  const pool = {
    async execute() {
      return [[
        { rate_id: 1, parking_type: 'STANDARD', day_type: 'WEEKDAY', start_time: '00:00:00', end_time: '17:00:00', price_per_hour: '35.00' },
        { rate_id: 2, parking_type: 'STANDARD', day_type: 'WEEKDAY', start_time: '17:00:00', end_time: '23:59:59', price_per_hour: '45.00' },
      ]];
    },
  };
  const pricing = new PricingEngineService();
  const quote = await pricing.quote({
    pool,
    locationId: 1,
    vehicleType: 'CAR',
    startTime: '2026-03-06T16:30:00',
    durationHours: 2,
  });

  assert.equal(quote.day_type, 'WEEKDAY');
  assert.equal(quote.total_cost, 85);
  assert.deepEqual(quote.rate_breakdown.map((part) => part.duration_hours), [0.5, 1.5]);
});

test('reservation locks the slot and rejects an overlapping confirmed booking', async () => {
  const statements = [];
  let rolledBack = false;
  const mallPool = {
    async execute() {
      return [[{ user_id: 12 }]];
    },
  };
  const connection = {
    async beginTransaction() {},
    async execute(sql) {
      statements.push(sql);
      if (sql.includes('SELECT s.slot_id')) {
        return [[{ slot_id: 31, vehicle_type: 'CAR', status: 'AVAILABLE' }]];
      }
      if (sql.includes('SELECT reservation_id FROM reservations')) {
        return [[{ reservation_id: 99 }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    async rollback() { rolledBack = true; },
    async commit() { throw new Error('Overlapping reservation must not commit'); },
    release() {},
  };
  const facilityPool = { async getConnection() { return connection; } };
  const pricingEngine = {
    async quote() {
      return { duration_hours: 1, total_cost: 45 };
    },
  };
  const service = new ReservationService(
    { MALL: mallPool, HOSPITAL: facilityPool, UNIVERSITY: facilityPool },
    pricingEngine,
  );

  await assert.rejects(
    service.create({
      nodeKey: 'HOSPITAL',
      locationId: 1,
      slotId: 31,
      userId: 12,
      startTime: '2035-03-06T10:00:00',
      endTime: '2035-03-06T11:00:00',
    }),
    (error) => error.status === 409,
  );
  assert.match(statements[0], /FOR UPDATE/);
  assert.match(statements[1], /FOR UPDATE/);
  assert.equal(statements.some((sql) => sql.includes('INSERT INTO reservations')), false);
  assert.equal(rolledBack, true);
});

test('reservation history removal hides cancelled and completed bookings without deleting records', async () => {
  for (const status of ['CANCELLED', 'COMPLETED']) {
    const statements = [];
    let committed = false;
    const connection = {
      async beginTransaction() {},
      async execute(sql, params) {
        statements.push({ sql, params });
        if (sql.includes('SELECT reservation_id, status, hidden_from_user')) {
          return [[{ reservation_id: 42, status, hidden_from_user: 0 }]];
        }
        if (sql.includes('UPDATE reservations SET hidden_from_user')) return [{ affectedRows: 1 }];
        throw new Error(`Unexpected SQL: ${sql}`);
      },
      async commit() { committed = true; },
      async rollback() { throw new Error('Successful history removal must not roll back'); },
      release() {},
    };
    const pool = { async getConnection() { return connection; } };
    const service = new ReservationService(
      { MALL: pool, HOSPITAL: pool, UNIVERSITY: pool },
      {},
    );

    const result = await service.removeFromHistory('MALL', 42, 12);

    assert.deepEqual(result, { reservation_id: 42, removed_from_history: true });
    assert.equal(committed, true);
    assert.equal(statements.length, 2);
    assert.match(statements[0].sql, /user_id = \?[\s\S]*FOR UPDATE/);
    assert.deepEqual(statements[0].params, [42, 12]);
    assert.match(statements[1].sql, /hidden_from_user = TRUE/);
  }
});

test('reservation history removal rejects confirmed bookings', async () => {
  let updated = false;
  let rolledBack = false;
  const connection = {
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes('SELECT reservation_id, status, hidden_from_user')) {
        return [[{ reservation_id: 42, status: 'CONFIRMED', hidden_from_user: 0 }]];
      }
      if (sql.includes('UPDATE reservations')) updated = true;
      return [{ affectedRows: 1 }];
    },
    async commit() { throw new Error('Confirmed bookings must not be hidden'); },
    async rollback() { rolledBack = true; },
    release() {},
  };
  const pool = { async getConnection() { return connection; } };
  const service = new ReservationService(
    { MALL: pool, HOSPITAL: pool, UNIVERSITY: pool },
    {},
  );

  await assert.rejects(
    service.removeFromHistory('MALL', 42, 12),
    (error) => error.status === 409,
  );
  assert.equal(updated, false);
  assert.equal(rolledBack, true);
});

test('admin reservation listing includes names resolved from the canonical user registry', async () => {
  const reservation = {
    reservation_id: 5,
    user_id: 12,
    start_time: '2035-03-06 10:00:00',
    location_name: 'Central',
  };
  const pool = {
    async query(sql) {
      if (sql.includes('FROM users WHERE user_id IN')) {
        return [[{ user_id: 12, name: 'Test User' }]];
      }
      if (sql.includes('FROM reservations r')) return [[reservation]];
      return [[]];
    },
  };
  const service = new ReservationService(
    { MALL: pool, HOSPITAL: pool, UNIVERSITY: pool },
    {},
  );

  const result = await service.listAll();

  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.userLookupStatus, 'ONLINE');
  assert.equal(result.reservations.length, 3);
  assert.ok(result.reservations.every((row) => row.user_name === 'Test User'));
});

test('admin reservation listing queries only the selected facility node', async () => {
  const queriedNodes = [];
  const mallPool = {
    async query(sql) {
      if (sql.includes('FROM users WHERE user_id IN')) return [[{ user_id: 12, name: 'Test User' }]];
      queriedNodes.push('MALL');
      return [[{ reservation_id: 1, user_id: 12, start_time: '2035-03-06 10:00:00' }]];
    },
  };
  const universityPool = {
    async query(sql) {
      queriedNodes.push('UNIVERSITY');
      return [[{ reservation_id: 2, user_id: 12, start_time: '2035-03-06 11:00:00' }]];
    },
  };
  const hospitalPool = {
    async query() {
      queriedNodes.push('HOSPITAL');
      return [[]];
    },
  };
  const service = new ReservationService(
    { MALL: mallPool, HOSPITAL: hospitalPool, UNIVERSITY: universityPool },
    {},
  );

  const result = await service.listAll('UNIVERSITY');

  assert.deepEqual(queriedNodes, ['UNIVERSITY']);
  assert.equal(result.reservations.length, 1);
  assert.equal(result.reservations[0].node_key, 'UNIVERSITY');
  assert.equal(result.reservations[0].user_name, 'Test User');
  assert.deepEqual(result.nodeStatus, { university: 'ONLINE' });
});

test('global metrics aggregate healthy nodes and mark failed nodes offline', async () => {
  const metricQueries = [];
  const metrics = [
    { total_capacity: 8, available: 5, occupied: 2, reserved: 1, revenue: '100.50', confirmed_reservations: 3 },
    null,
    { total_capacity: 12, available: 8, occupied: 3, reserved: 1, revenue: '20.00', confirmed_reservations: 2 },
  ];
  const pools = {
    MALL: { async query(query) { metricQueries.push(query.sql); return [[metrics[0]]]; } },
    HOSPITAL: { async query() { throw new Error('node down'); } },
    UNIVERSITY: { async query() { return [[metrics[2]]]; } },
  };
  const result = await new DistributedQueryService(pools).getGlobalMetrics();

  assert.equal(result.status, 'PARTIAL');
  assert.deepEqual(result.nodeStatus, { mall: 'ONLINE', hospital: 'OFFLINE', university: 'ONLINE' });
  assert.deepEqual(result.totals, {
    total_capacity: 20,
    available: 13,
    occupied: 5,
    reserved: 2,
    revenue: 120.5,
    confirmed_reservations: 5,
  });
  assert.match(metricQueries[0], /\(SELECT COUNT\(\*\) FROM parking_slots\) AS total_capacity/);
  assert.doesNotMatch(metricQueries[0], /SUM\(capacity\) FROM locations/);
});

test('location listings derive displayed capacity from actual parking slots', async () => {
  const queries = [];
  const pool = {
    async query(query, values) {
      queries.push({ sql: query.sql, values });
      return [[{ location_id: 1, name: 'Central', capacity: 3 }]];
    },
  };
  const service = new DistributedQueryService({ MALL: pool, HOSPITAL: pool, UNIVERSITY: pool });

  const result = await service.listLocations({ city: 'Noida' });

  assert.equal(result.locations.length, 3);
  assert.equal(result.locations[0].capacity, 3);
  assert.deepEqual(queries.map(({ values }) => values), [['Noida'], ['Noida'], ['Noida']]);
  assert.ok(queries.every(({ sql }) => /\(SELECT COUNT\(\*\) FROM parking_slots s[\s\S]*JOIN parking_areas a[\s\S]*a\.location_id = l\.location_id\) AS capacity/.test(sql)));
});

test('prediction service returns model output and persists a forecast', async () => {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('FROM locations')) return [[{ location_id: 1, name: 'Central', capacity: 8 }]];
      if (sql.includes('INSERT INTO predictions')) return [{ insertId: 55 }];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const fetchImpl = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.capacity, 8);
    return {
      ok: true,
      async json() {
        return {
          status: 'SUCCESS',
          predicted_occupancy_pct: 75.5,
          predicted_occupied_slots: 6,
          predicted_available_slots: 2,
          demand_level: 'MODERATE',
          model_name: 'XGBoost',
          test_metrics: { MAE: 2.01, RMSE: 3.51, r2: 0.98 },
        };
      },
    };
  };
  const service = new PredictionService(
    { MALL: pool, HOSPITAL: pool, UNIVERSITY: pool },
    { serviceUrl: 'http://ai-test', fetchImpl },
  );
  const prediction = await service.predict({
    node_key: 'MALL',
    location_id: 1,
    current_occupancy: 6,
    target_timestamp: '2035-03-06T11:00:00',
    lag_occupancy_pct: 70,
  });

  assert.equal(prediction.status, 'SUCCESS');
  assert.equal(prediction.prediction_id, 55);
  assert.equal(prediction.predicted_available_slots, 2);
  assert.equal(calls.filter((call) => call.sql.includes('INSERT INTO predictions')).length, 1);
});

test('prediction service preserves the insufficient-data fallback without persisting it', async () => {
  let inserts = 0;
  const pool = {
    async execute(sql) {
      if (sql.includes('FROM locations')) return [[{ location_id: 1, name: 'Central', capacity: 8 }]];
      if (sql.includes('INSERT INTO predictions')) inserts += 1;
      return [[]];
    },
  };
  const service = new PredictionService(
    { MALL: pool, HOSPITAL: pool, UNIVERSITY: pool },
    {
      serviceUrl: 'http://ai-test',
      fetchImpl: async () => ({
        ok: true,
        async json() { return { status: 'INSUFFICIENT_DATA', message: 'No trained model' }; },
      }),
    },
  );
  const result = await service.predict({
    node_key: 'MALL',
    location_id: 1,
    current_occupancy: 2,
    target_timestamp: '2035-03-06T11:00:00',
  });

  assert.deepEqual(result, { status: 'INSUFFICIENT_DATA', message: 'No trained model' });
  assert.equal(inserts, 0);
});
