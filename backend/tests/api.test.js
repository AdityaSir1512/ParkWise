import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

import { createApp } from '../src/app.js';
import { createToken } from '../src/middleware/auth.js';

process.env.JWT_SECRET = 'parkwise-test-secret';

const noQueryPool = {
  async execute() {
    throw new Error('Unexpected database query');
  },
  async query() {
    throw new Error('Unexpected database query');
  },
};

async function startTestServer(t, { pools, services }) {
  const server = createApp({ pools, services }).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function testServices() {
  return {
    distributedQueryService: {
      async getGlobalMetrics() { return { status: 'SUCCESS', totals: {} }; },
      async getNodeHealth() { return { mall: 'ONLINE', hospital: 'ONLINE', university: 'ONLINE' }; },
      async listLocations() { return { locations: [], nodeStatus: {} }; },
    },
    digitalTwinService: {},
    pricingEngine: {},
    reservationService: {
      async create() { throw new Error('Reservation should not be called for invalid input'); },
      async listForUser() { return { reservations: [] }; },
      async listAll() { return { reservations: [] }; },
    },
    predictionService: {},
  };
}

test('auth login returns a token usable by /me without exposing the password hash', async (t) => {
  const passwordHash = await bcrypt.hash('correct-horse-battery', 4);
  const mallPool = {
    async execute(sql) {
      if (sql.includes('password_hash') && sql.includes('WHERE email')) {
        return [[{
          user_id: 7,
          name: 'Test User',
          email: 'user@example.com',
          phone: null,
          password_hash: passwordHash,
          role: 'PUBLIC',
        }]];
      }
      if (sql.includes('WHERE user_id')) {
        return [[{ user_id: 7, name: 'Test User', email: 'user@example.com', phone: null, role: 'PUBLIC' }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const pools = { MALL: mallPool, HOSPITAL: noQueryPool, UNIVERSITY: noQueryPool };
  const baseUrl = await startTestServer(t, { pools, services: testServices() });

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'user@example.com', password: 'correct-horse-battery' }),
  });
  assert.equal(login.status, 200);
  const { user, token } = await login.json();
  assert.equal(user.id, 7);
  assert.equal(user.role, 'PUBLIC');
  assert.equal(Object.hasOwn(user, 'password_hash'), false);

  const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, 'user@example.com');
});

test('registration creates a PUBLIC account in the canonical mall registry', async (t) => {
  const statements = [];
  const mallPool = {
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.startsWith('SELECT user_id')) return [[]];
      if (sql.startsWith('INSERT INTO users')) return [{ insertId: 19 }];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const pools = { MALL: mallPool, HOSPITAL: noQueryPool, UNIVERSITY: noQueryPool };
  const baseUrl = await startTestServer(t, { pools, services: testServices() });

  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'New Account',
      email: 'new@example.com',
      password: 'strong-password',
    }),
  });
  assert.equal(response.status, 201);
  const { user, token } = await response.json();
  assert.equal(user.id, 19);
  assert.equal(user.role, 'PUBLIC');
  assert.ok(token);
  const insert = statements.find((statement) => statement.sql.startsWith('INSERT INTO users'));
  assert.equal(insert.params[4], 'PUBLIC');
  assert.equal(await bcrypt.compare('strong-password', insert.params[2]), true);
});

test('protected admin endpoints enforce authentication and ADMIN role', async (t) => {
  const pools = { MALL: noQueryPool, HOSPITAL: noQueryPool, UNIVERSITY: noQueryPool };
  const baseUrl = await startTestServer(t, { pools, services: testServices() });

  const anonymous = await fetch(`${baseUrl}/api/admin/kpis`);
  assert.equal(anonymous.status, 401);

  const publicToken = createToken({ id: 8, email: 'public@example.com', role: 'PUBLIC' });
  const forbidden = await fetch(`${baseUrl}/api/admin/kpis`, {
    headers: { authorization: `Bearer ${publicToken}` },
  });
  assert.equal(forbidden.status, 403);

  const adminToken = createToken({ id: 1, email: 'admin@example.com', role: 'ADMIN' });
  const permitted = await fetch(`${baseUrl}/api/admin/kpis`, {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(permitted.status, 200);
});

test('admin user detail includes profile and registered vehicles', async (t) => {
  const mallPool = {
    async execute(sql) {
      if (sql.includes('FROM users WHERE user_id = ?')) {
        return [[{ user_id: 7, name: 'Test User', email: 'user@example.com', phone: '12345', role: 'PUBLIC', created_at: '2026-01-01' }]];
      }
      if (sql.includes('FROM vehicles WHERE user_id = ?')) {
        return [[{ vehicle_id: 3, vehicle_number: 'TEST-123', vehicle_type: 'CAR' }]];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const pools = { MALL: mallPool, HOSPITAL: noQueryPool, UNIVERSITY: noQueryPool };
  const baseUrl = await startTestServer(t, { pools, services: testServices() });

  const publicToken = createToken({ id: 8, email: 'public@example.com', role: 'PUBLIC' });
  const forbidden = await fetch(`${baseUrl}/api/admin/users/7`, {
    headers: { authorization: `Bearer ${publicToken}` },
  });
  assert.equal(forbidden.status, 403);

  const adminToken = createToken({ id: 1, email: 'admin@example.com', role: 'ADMIN' });
  const response = await fetch(`${baseUrl}/api/admin/users/7`, {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).user, {
    user_id: 7,
    name: 'Test User',
    email: 'user@example.com',
    phone: '12345',
    role: 'PUBLIC',
    created_at: '2026-01-01',
    vehicles: [{ vehicle_id: 3, vehicle_number: 'TEST-123', vehicle_type: 'CAR' }],
  });
});

test('admin reservation list passes and validates the selected facility node', async (t) => {
  const calls = [];
  const services = testServices();
  services.reservationService.listAll = async (nodeKey) => {
    calls.push(nodeKey);
    return { reservations: [] };
  };
  const pools = { MALL: noQueryPool, HOSPITAL: noQueryPool, UNIVERSITY: noQueryPool };
  const baseUrl = await startTestServer(t, { pools, services });
  const adminToken = createToken({ id: 1, email: 'admin@example.com', role: 'ADMIN' });
  const headers = { authorization: `Bearer ${adminToken}` };

  const response = await fetch(`${baseUrl}/api/admin/reservations?node_key=university`, { headers });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, ['UNIVERSITY']);

  const invalid = await fetch(`${baseUrl}/api/admin/reservations?node_key=UNKNOWN`, { headers });
  assert.equal(invalid.status, 400);
});

test('reservation endpoint rejects invalid schema before accessing its service', async (t) => {
  const pools = { MALL: noQueryPool, HOSPITAL: noQueryPool, UNIVERSITY: noQueryPool };
  const baseUrl = await startTestServer(t, { pools, services: testServices() });
  const token = createToken({ id: 8, email: 'public@example.com', role: 'PUBLIC' });

  const response = await fetch(`${baseUrl}/api/reservations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ slot_id: 'not-a-slot' }),
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'Invalid request');
});

test('reservation history removal requires authentication and uses the signed-in user', async (t) => {
  const calls = [];
  const services = testServices();
  services.reservationService.removeFromHistory = async (...args) => {
    calls.push(args);
    return { reservation_id: 42, removed_from_history: true };
  };
  const pools = { MALL: noQueryPool, HOSPITAL: noQueryPool, UNIVERSITY: noQueryPool };
  const baseUrl = await startTestServer(t, { pools, services });

  const anonymous = await fetch(`${baseUrl}/api/reservations/MALL/42/history`, { method: 'DELETE' });
  assert.equal(anonymous.status, 401);
  assert.equal(calls.length, 0);

  const token = createToken({ id: 8, email: 'public@example.com', role: 'PUBLIC' });
  const response = await fetch(`${baseUrl}/api/reservations/MALL/42/history`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reservation_id: 42, removed_from_history: true });
  assert.deepEqual(calls, [['MALL', '42', 8]]);
});
