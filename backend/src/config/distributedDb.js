import mysql from 'mysql2/promise';

export const NODE_KEYS = Object.freeze(['MALL', 'HOSPITAL', 'UNIVERSITY']);

const NODE_ENV = Object.freeze({
  MALL: 'MALL',
  HOSPITAL: 'HOSPITAL',
  UNIVERSITY: 'UNIVERSITY',
});

export function createPools(env = process.env, poolFactory = mysql.createPool) {
  const pools = {};
  for (const nodeKey of NODE_KEYS) {
    const prefix = NODE_ENV[nodeKey];
    pools[nodeKey] = poolFactory({
      host: env[`${prefix}_DB_HOST`] ?? env[`${prefix}_HOST`] ?? `mysql-${nodeKey.toLowerCase()}`,
      port: Number(env[`${prefix}_DB_PORT`] ?? env[`${prefix}_PORT`] ?? 3306),
      database: env[`${prefix}_DB_NAME`] ?? env[`${prefix}_NAME`] ?? `parkwise_${nodeKey.toLowerCase()}`,
      user: env.DB_USER ?? 'parkwise',
      password: env.DB_PASSWORD,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: Number(env.DB_CONNECT_TIMEOUT ?? 5000),
      dateStrings: true,
    });
  }
  return Object.freeze(pools);
}

export const pools = createPools();
export const identityPool = pools.MALL;

export function normalizeNodeKey(value) {
  const nodeKey = String(value ?? '').trim().toUpperCase();
  if (!NODE_KEYS.includes(nodeKey)) {
    const error = new Error('node_key must be MALL, HOSPITAL, or UNIVERSITY');
    error.status = 400;
    throw error;
  }
  return nodeKey;
}

export function poolForNode(poolMap, nodeKey) {
  return poolMap[normalizeNodeKey(nodeKey)];
}
