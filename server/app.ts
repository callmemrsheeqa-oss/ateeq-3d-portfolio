import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { aiRouter } from './routes/ai.ts';
import { apiRouter as contactRouter } from './routes/contact.ts';
import { publicRouter } from './routes/public.ts';

export interface CreateApiAppOptions {
  includeApiNotFound?: boolean;
}

let cachedAdminRouterPromise: Promise<express.Router> | null = null;

async function getAdminRouter(): Promise<express.Router> {
  if (!cachedAdminRouterPromise) {
    cachedAdminRouterPromise = import('./routes/admin.ts').then((mod) => mod.adminRouter);
  }
  return cachedAdminRouterPromise;
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', contactRouter);
  app.use('/api', publicRouter);
  app.use('/api/ai', aiRouter);

  // Lazy-load admin routes & auth dependencies only when /api/admin/* is requested
  app.use('/api/admin', (req: Request, res: Response, next: NextFunction) => {
    getAdminRouter()
      .then((router) => router(req, res, next))
      .catch(next);
  });

  if (options.includeApiNotFound) {
    app.use('/api', (_req, res) => {
      res.status(404).json({ ok: false, error: 'API route not found.' });
    });
  }

  // Global error handler (including Multer upload validation and JSON parse errors)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ ok: false, code: 'INVALID_JSON', error: 'Invalid JSON request body.' });
      return;
    }
    console.error('Unhandled API error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error.';
    const status = message.includes('Only ') || message.includes('File too large') ? 400 : 500;
    res.status(status).json({ ok: false, error: message });
  });

  return app;
}
