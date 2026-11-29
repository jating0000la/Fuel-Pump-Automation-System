import express from 'express';
import cors from 'cors';
import { serverConfig, pool } from './config';
import { runMigrations } from './database/migrate';
import { runSeed } from './database/seed';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

import fuelRateRoutes from './routes/fuelRateRoutes';
import contractorRoutes from './routes/contractorRoutes';
import paymentRoutes from './routes/paymentRoutes';
import productRoutes from './routes/productRoutes';
import expenseRoutes from './routes/expenseRoutes';
import ioclRoutes from './routes/ioclRoutes';
import authRoutes from './routes/authRoutes';
import masterRoutes from './routes/masterRoutes';
import reportRoutes from './routes/reportRoutes';
import shiftRoutes from './routes/shiftRoutes';
import userRoutes from './routes/userRoutes';
import auditRoutes from './routes/auditRoutes';
import workRoutes from './routes/workRoutes';

async function bootstrap(): Promise<void> {
  // Verify database connection
  try {
    const client = await pool.connect();
    await client.query('SELECT 1');
    client.release();
    console.log('[server] Database connected');
  } catch (err) {
    console.error('[server] Database connection failed:', (err as Error).message);
    process.exit(1);
  }

  // Run migrations and seeds
  await runMigrations();
  await runSeed();

  const app = express();

  // Middleware
  app.use(cors({ origin: serverConfig.clientUrl }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ success: true, data: { status: 'ok', timestamp: new Date().toISOString() } });
  });

  // Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/master', masterRoutes);
  app.use('/api/fuel-rates', fuelRateRoutes);
  app.use('/api/contractors', contractorRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/iocl', ioclRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/shift', shiftRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/work', workRoutes);

  // 404 + error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  const listener = app.listen(serverConfig.port, serverConfig.host, () => {
    console.log(`[server] Pump System API running on http://${serverConfig.host}:${serverConfig.port}`);
  });
  listener.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[server] Port ${serverConfig.port} is already in use. Set PORT to an available port in .env.`);
    } else {
      console.error('[server] Failed to bind HTTP listener:', err);
    }
    process.exitCode = 1;
  });
}

bootstrap().catch((err) => {
  console.error('[server] Failed to start:', err);
  process.exit(1);
});
