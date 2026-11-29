import type { IncomingMessage, ServerResponse } from 'node:http';
import type express from 'express';
import { createApiApp } from '../server/app.ts';

interface VercelIncomingMessage extends IncomingMessage {
  body?: unknown;
  _body?: boolean;
}

const apiApp = createApiApp({ includeApiNotFound: true });

export default async function handler(
  req: VercelIncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (!req.socket) {
    const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    Object.defineProperty(req, 'socket', {
      value: { remoteAddress: forwardedFor || '127.0.0.1' },
      configurable: true,
    });
  }

  // Handle pre-parsed bodies in Vercel Node runtime so express.json() does not wait on a drained stream
  if (req.body !== undefined && !Buffer.isBuffer(req.body)) {
    if (typeof req.body === 'string') {
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (contentType.includes('application/json')) {
        try {
          req.body = req.body.trim() ? JSON.parse(req.body) : {};
        } catch {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              ok: false,
              code: 'INVALID_JSON',
              error: 'Invalid JSON request body.',
            }),
          );
          return;
        }
      }
    }
    req._body = true;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    res.once('finish', done);
    res.once('close', done);
    apiApp(req as unknown as express.Request, res as unknown as express.Response);
  });
}
