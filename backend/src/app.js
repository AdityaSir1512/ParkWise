import 'dotenv/config';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';

import { pools as defaultPools } from './config/distributedDb.js';
import { createAdminRouter } from './routes/admin.js';
import { createAnalyticsRouter } from './routes/analytics.js';
import { createAuthRouter } from './routes/auth.js';
import { createLocationsRouter } from './routes/locations.js';
import { createParkingRouter } from './routes/parking.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createRatesRouter } from './routes/rates.js';
import { createReservationsRouter } from './routes/reservations.js';
import { createSlotsRouter } from './routes/slots.js';
import { createUsersRouter } from './routes/users.js';
import { createVehiclesRouter } from './routes/vehicles.js';
import { createServices } from './services/index.js';

export function createApp({
  pools = defaultPools,
  services = createServices(pools),
} = {}) {
  const app = express();
  app.locals.pools = pools;
  app.locals.services = services;

  app.use(cors({ origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(rateLimit({ windowMs: 60_000, limit: 120 }));

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'backend' }));
  app.use('/api/auth', createAuthRouter({ pools }));
  app.use('/api/users', createUsersRouter({ pools }));
  app.use('/api/vehicles', createVehiclesRouter({ pools }));
  app.use('/api/locations', createLocationsRouter(services));
  app.use('/api/parking', createParkingRouter(services));
  app.use('/api/slots', createSlotsRouter(services));
  app.use('/api/rates', createRatesRouter({ pools, ...services }));
  app.use('/api/reservations', createReservationsRouter(services));
  app.use('/api/predictions', createPredictionsRouter(services));
  app.use('/api/analytics', createAnalyticsRouter({ pools, ...services }));
  app.use('/api/admin', createAdminRouter({ pools, ...services }));

  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ZodError) {
      return res.status(400).json({ error: 'Invalid request', details: error.issues });
    }
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'A record with the supplied unique value already exists' });
    }
    if (error.code === 'ER_NO_REFERENCED_ROW_2' || error.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({ error: 'The record is referenced by other data or a related record is missing' });
    }
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
      ? error.status
      : ['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST'].includes(error.code) ? 503 : 500;
    console.error(error);
    return res.status(status).json({
      error: status === 500 ? 'Internal server error' : error.message,
      ...(error.code && status !== 500 ? { code: error.code } : {}),
    });
  });
  return app;
}

const isEntryPoint = process.argv[1]
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntryPoint) {
  const app = createApp();
  const port = Number(process.env.PORT ?? 4000);
  app.listen(port, () => console.log(`ParkWise backend listening on ${port}`));
}
