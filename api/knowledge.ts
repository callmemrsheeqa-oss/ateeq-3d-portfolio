import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  authorizeKnowledgeEndpointRequest,
  produceDirectPortfolioKnowledge,
} from '../server/services/knowledgeService.ts';

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, {
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      error: 'Method not allowed. Use GET.',
    });
    return;
  }

  const auth = authorizeKnowledgeEndpointRequest(req.headers);
  if (!auth.ok) {
    sendJson(res, auth.statusCode, {
      ok: false,
      code: auth.code,
      error: auth.error,
    });
    return;
  }

  const result = await produceDirectPortfolioKnowledge();
  if (!result.ok) {
    sendJson(res, 503, {
      ok: false,
      knowledgeStatus: result.knowledgeStatus,
      error: result.error,
    });
    return;
  }

  sendJson(
    res,
    200,
    {
      ok: true,
      ...result.snapshot,
    },
    {
      'X-Knowledge-Version': result.snapshot.version,
    },
  );
}
