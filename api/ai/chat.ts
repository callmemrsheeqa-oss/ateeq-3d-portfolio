import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveMuavinErrorResponse } from '../../server/controllers/aiController.ts';
import { parseKnowledgeHopHeader } from '../../server/services/knowledgeService.ts';
import { askMuavinAi, type ChatTurn } from '../../server/services/muavinService.ts';

const MAX_BODY_BYTES = 64 * 1024;

interface VercelIncomingMessage extends IncomingMessage {
  body?: unknown;
}

function sendJson(res: ServerResponse, statusCode: number, payload: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readRequestBody(req: VercelIncomingMessage): Promise<Record<string, unknown> | null> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body) as Record<string, unknown>;
    }
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body as Record<string, unknown>;
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('BODY_TOO_LARGE');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
}

export default async function handler(req: VercelIncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, {
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      error: 'Method not allowed. Use POST.',
    });
    return;
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = await readRequestBody(req);
  } catch (err) {
    if (err instanceof Error && err.message === 'BODY_TOO_LARGE') {
      sendJson(res, 413, {
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        error: 'Request payload is too large.',
      });
      return;
    }
    sendJson(res, 400, {
      ok: false,
      code: 'INVALID_JSON',
      error: 'Invalid JSON request body.',
    });
    return;
  }

  // Strictly validate user message & history; ignore any client-injected knowledge payload
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (message.length < 1 || message.length > 800) {
    sendJson(res, 400, {
      ok: false,
      code: 'VALIDATION_ERROR',
      error: 'Please enter a message between 1 and 800 characters.',
    });
    return;
  }

  const rawHistory = Array.isArray(body?.history) ? body.history : [];
  const history: ChatTurn[] = rawHistory
    .slice(-8)
    .filter(
      (item): item is { role: 'user' | 'assistant'; content: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0,
    )
    .map((item) => ({
      role: item.role,
      content: item.content.trim().slice(0, 1200),
    }));

  const rawHopHeader =
    typeof req.headers['x-muavin-knowledge-hop'] === 'string'
      ? req.headers['x-muavin-knowledge-hop']
      : '';
  const incomingHop = parseKnowledgeHopHeader(rawHopHeader);
  if (incomingHop === null) {
    sendJson(res, 400, {
      ok: false,
      code: 'INVALID_HOP_HEADER',
      error: 'Invalid X-Muavin-Knowledge-Hop header.',
    });
    return;
  }

  try {
    const forwardedHost =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : '';
    const requestHost =
      forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host : undefined);
    const result = await askMuavinAi(message, history, requestHost, incomingHop);
    sendJson(res, 200, {
      ok: true,
      reply: result.reply,
      model: result.model,
      knowledgeVersion: result.knowledgeVersion,
    });
  } catch (error) {
    const mapped = resolveMuavinErrorResponse(error);
    sendJson(res, mapped.status, mapped.body);
  }
}
