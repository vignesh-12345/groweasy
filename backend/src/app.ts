import express, { Express } from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { config } from './config';
import { healthRouter } from './routes/health.routes';
import { importRouter } from './routes/import.routes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

function corsOrigin(): boolean | string[] {
  if (config.corsOrigin === '*') return true;
  return config.corsOrigin.split(',').map((origin) => origin.trim());
}

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: corsOrigin() }));
  app.use(express.json({ limit: '1mb' }));

  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.use('/api/health', healthRouter);
  app.use('/api/import', importRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
