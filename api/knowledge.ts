import type { IncomingMessage, ServerResponse } from 'node:http';
import { authorizedKnowledgeRequest, getAuthoritativePortfolioKnowledge } from '../server/services/knowledgeService.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'X-Muavin-Knowledge-Secret');
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }
  if (!authorizedKnowledgeRequest(req.headers['x-muavin-knowledge-secret'])) {
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
    return;
  }
  try {
    const knowledge = await getAuthoritativePortfolioKnowledge();
    res.statusCode = 200;
    res.setHeader('X-Knowledge-Version', knowledge.version);
    res.end(JSON.stringify({ ok: true, ...knowledge }));
  } catch {
    res.statusCode = 503;
    res.end(JSON.stringify({ ok: false, knowledgeStatus: 'unavailable' }));
  }
}
