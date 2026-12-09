import crypto from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import net from 'node:net';
import { isDatabaseConfigured } from '../../src/db/index.ts';
import { getPublishedAiContext } from './portfolioService.ts';
import {
  buildPublicKnowledgeSnapshot,
  buildSourceOnlyBundle,
  checkStaticResumeFallback,
  type KnowledgeSourceBundle,
  type PublicKnowledgeSnapshot,
} from './knowledgeRegistry.ts';

export type KnowledgeResolutionResult =
  | {
      ok: true;
      snapshot: PublicKnowledgeSnapshot;
    }
  | {
      ok: false;
      knowledgeStatus: 'unavailable';
      error: string;
    };

export type KnowledgeEndpointAuthResult =
  | { ok: true }
  | { ok: false; statusCode: number; code: string; error: string };

const REMOTE_KNOWLEDGE_TIMEOUT_MS = 8000;

function timingSafeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getHeaderString(headers: IncomingHttpHeaders, name: string): string {
  const raw = headers[name.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] || '').trim();
  return typeof raw === 'string' ? raw.trim() : '';
}

export function parseKnowledgeHopHeader(rawHop: string): number | null {
  const trimmed = rawHop.trim();
  if (!trimmed) return 0;
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Enforces shared-secret verification and circular-request protection on GET /api/knowledge.
 * - Rejects missing/invalid X-Muavin-Knowledge-Secret (or Bearer token) with HTTP 401 whenever configured.
 * - Fails closed in production if MUAVIN_KNOWLEDGE_SECRET is missing (HTTP 503).
 * - Allows omitted (0) or legitimate first-hop (1) requests; rejects recursive hops (>= 2) with HTTP 508.
 */
export function authorizeKnowledgeEndpointRequest(
  headers: IncomingHttpHeaders,
): KnowledgeEndpointAuthResult {
  const configuredSecret = process.env.MUAVIN_KNOWLEDGE_SECRET?.trim() || '';
  const isProductionRuntime =
    process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

  if (!configuredSecret) {
    if (isProductionRuntime) {
      return {
        ok: false,
        statusCode: 503,
        code: 'KNOWLEDGE_SECRET_NOT_CONFIGURED',
        error: 'MUAVIN_KNOWLEDGE_SECRET must be configured for knowledge endpoint access.',
      };
    }
  } else {
    const secretHeader = getHeaderString(headers, 'x-muavin-knowledge-secret');
    const authHeader = getHeaderString(headers, 'authorization');
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const candidate = secretHeader || bearerToken;

    if (!candidate || !timingSafeEqualUtf8(candidate, configuredSecret)) {
      return {
        ok: false,
        statusCode: 401,
        code: 'UNAUTHORIZED',
        error: 'Unauthorized knowledge request.',
      };
    }
  }

  const hopHeader = getHeaderString(headers, 'x-muavin-knowledge-hop');
  const hopCount = parseKnowledgeHopHeader(hopHeader);
  if (hopCount === null) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_HOP_HEADER',
      error: 'Invalid X-Muavin-Knowledge-Hop header.',
    };
  }

  if (hopCount >= 2) {
    return {
      ok: false,
      statusCode: 508,
      code: 'CIRCULAR_REQUEST_BLOCKED',
      error: 'Recursive knowledge endpoint request blocked.',
    };
  }

  return { ok: true };
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1') {
    return false;
  }

  if (
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.internal') ||
    lower.endsWith('.local') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipVersion = net.isIP(hostname);
  if (ipVersion === 4) {
    const parts = hostname.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower === '::'
    ) {
      return true;
    }
  }

  return false;
}

export function validateTrustedKnowledgeUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1';

  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error('PORTFOLIO_KNOWLEDGE_URL must use HTTPS (HTTP allowed only for localhost).');
  }

  if (isPrivateOrBlockedHost(host)) {
    throw new Error('PORTFOLIO_KNOWLEDGE_URL targets a restricted internal host.');
  }

  return parsed;
}

export function isSelfKnowledgeUrl(rawUrl: string, requestHost?: string): boolean {
  try {
    const target = new URL(rawUrl.trim());
    const targetPath = target.pathname.replace(/\/+$/, '');
    if (targetPath !== '/api/knowledge') {
      return false;
    }

    const selfHosts = new Set<string>();
    const addCandidate = (candidate?: string) => {
      const val = candidate?.trim();
      if (!val || val === 'MY_APP_URL') return;
      try {
        const normalized = val.includes('://') ? new URL(val).host : val;
        if (normalized) selfHosts.add(normalized.toLowerCase());
      } catch {
        selfHosts.add(val.toLowerCase());
      }
    };

    addCandidate(requestHost);
    addCandidate(process.env.APP_URL);
    addCandidate(process.env.VERCEL_URL);
    addCandidate(process.env.VERCEL_PROJECT_PRODUCTION_URL);
    addCandidate(process.env.VERCEL_BRANCH_URL);
    const localPort = String(process.env.PORT || '3000');
    selfHosts.add(`localhost:${localPort}`);
    selfHosts.add(`127.0.0.1:${localPort}`);

    return selfHosts.has(target.host.toLowerCase());
  } catch {
    return false;
  }
}

async function fetchRemoteKnowledge(
  rawUrl: string,
  incomingHop = 0,
): Promise<KnowledgeResolutionResult> {
  if (incomingHop >= 1) {
    return {
      ok: false,
      knowledgeStatus: 'unavailable',
      error: 'Recursive remote knowledge fetch blocked.',
    };
  }

  let targetUrl: URL;
  try {
    targetUrl = validateTrustedKnowledgeUrl(rawUrl);
  } catch (err) {
    console.error('Invalid PORTFOLIO_KNOWLEDGE_URL:', err);
    return {
      ok: false,
      knowledgeStatus: 'unavailable',
      error: 'Configured PORTFOLIO_KNOWLEDGE_URL is invalid.',
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Cache-Control': 'no-store',
    'X-Muavin-Knowledge-Hop': String(incomingHop + 1),
  };
  const sharedSecret = process.env.MUAVIN_KNOWLEDGE_SECRET?.trim();
  if (sharedSecret) {
    headers['X-Muavin-Knowledge-Secret'] = sharedSecret;
  }

  try {
    const response = await fetch(targetUrl.toString(), {
      method: 'GET',
      headers,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(REMOTE_KNOWLEDGE_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const locationHeader = response.headers.get('location') || '';
      const redirectHint = locationHeader
        ? ` (redirect target: ${locationHeader.split('?')[0]})`
        : '';
      return {
        ok: false,
        knowledgeStatus: 'unavailable',
        error: `Portfolio knowledge endpoint returned HTTP ${response.status} redirect${redirectHint} instead of live JSON. Ensure PORTFOLIO_KNOWLEDGE_URL targets a direct non-authenticated Cloud Run or API URL.`,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        knowledgeStatus: 'unavailable',
        error: `Portfolio knowledge endpoint returned HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as Record<string, unknown> | null;
    if (
      !payload ||
      typeof payload !== 'object' ||
      payload.ok === false ||
      payload.knowledgeStatus !== 'ready' ||
      typeof payload.version !== 'string' ||
      !payload.sections ||
      typeof payload.sections !== 'object'
    ) {
      return {
        ok: false,
        knowledgeStatus: 'unavailable',
        error: 'Portfolio knowledge endpoint returned an invalid snapshot.',
      };
    }

    const snapshot: PublicKnowledgeSnapshot = {
      schemaVersion: '2026-11-sync-v1',
      version: payload.version,
      retrievedAt:
        typeof payload.retrievedAt === 'string' && payload.retrievedAt
          ? payload.retrievedAt
          : new Date().toISOString(),
      knowledgeStatus: 'ready',
      sourceMode: 'remote',
      counts: (payload.counts as PublicKnowledgeSnapshot['counts']) || {
        projects: Array.isArray((payload.sections as Record<string, unknown>).projects)
          ? ((payload.sections as Record<string, unknown>).projects as unknown[]).length
          : 0,
        skills: 0,
        educations: 0,
        experiences: 0,
        teachings: 0,
        learningItems: 0,
        journeyMilestones: 0,
        interests: 0,
        awards: 0,
        certificates: 0,
        galleryImages: 0,
        socialLinks: 0,
        customKnowledge: 0,
        cvAvailable: false,
      },
      sections: payload.sections as Record<string, unknown>,
    };

    return { ok: true, snapshot };
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    console.error('Failed to fetch remote portfolio knowledge:', err);
    return {
      ok: false,
      knowledgeStatus: 'unavailable',
      error: isTimeout
        ? `Timed out waiting for live portfolio knowledge source after ${REMOTE_KNOWLEDGE_TIMEOUT_MS}ms.`
        : 'Unable to reach live portfolio knowledge source.',
    };
  }
}

/**
 * Direct authoritative knowledge producer used by GET /api/knowledge.
 * Never makes outbound HTTP calls to PORTFOLIO_KNOWLEDGE_URL, preventing circular API requests.
 */
export async function produceDirectPortfolioKnowledge(): Promise<KnowledgeResolutionResult> {
  const hasDatabase = isDatabaseConfigured();

  if (hasDatabase) {
    try {
      const dbContext = await getPublishedAiContext();
      const sourceBundle: KnowledgeSourceBundle = {
        profile: dbContext.profile,
        settings: dbContext.settings,
        projects: dbContext.projects,
        skills: dbContext.skills,
        educations: dbContext.educations,
        experiences: dbContext.experiences,
        teachings: dbContext.teachings,
        learningItems: dbContext.learningItems,
        journeyMilestones: dbContext.journeyMilestones,
        awards: dbContext.awards,
        certificates: dbContext.certificates,
        gallery: dbContext.gallery,
        activeCv: dbContext.activeCv || checkStaticResumeFallback(),
        socialLinks: dbContext.socialLinks,
        customKnowledge: dbContext.customKnowledge,
      };

      const snapshot = buildPublicKnowledgeSnapshot(sourceBundle, 'database+source');
      return { ok: true, snapshot };
    } catch (err) {
      console.error('Authoritative DB knowledge resolution failed:', err);
      return {
        ok: false,
        knowledgeStatus: 'unavailable',
        error: 'Portfolio database knowledge could not be retrieved right now.',
      };
    }
  }

  return produceSourceOnlyKnowledge();
}

function produceSourceOnlyKnowledge(): KnowledgeResolutionResult {
  const snapshot = buildPublicKnowledgeSnapshot(buildSourceOnlyBundle(), 'source-only');
  return { ok: true, snapshot };
}

export interface KnowledgeResolutionPlan {
  configuredMode: 'database+source' | 'remote' | 'source-only';
  databaseConfigured: boolean;
  remoteUrlConfigured: boolean;
  remoteUrlTarget: string | null;
  selfLoopBlocked: boolean;
}

export function getKnowledgeResolutionPlan(options?: {
  requestHost?: string;
}): KnowledgeResolutionPlan {
  const databaseConfigured = isDatabaseConfigured();
  const remoteKnowledgeUrl = process.env.PORTFOLIO_KNOWLEDGE_URL?.trim() || '';
  let remoteUrlTarget: string | null = null;
  if (remoteKnowledgeUrl) {
    try {
      const parsed = new URL(remoteKnowledgeUrl);
      remoteUrlTarget = `${parsed.origin}${parsed.pathname}`;
    } catch {
      remoteUrlTarget = 'invalid_url';
    }
  }

  if (databaseConfigured) {
    return {
      configuredMode: 'database+source',
      databaseConfigured: true,
      remoteUrlConfigured: Boolean(remoteKnowledgeUrl),
      remoteUrlTarget,
      selfLoopBlocked: false,
    };
  }

  const selfLoopBlocked = remoteKnowledgeUrl
    ? isSelfKnowledgeUrl(remoteKnowledgeUrl, options?.requestHost)
    : false;

  if (remoteKnowledgeUrl && !selfLoopBlocked) {
    return {
      configuredMode: 'remote',
      databaseConfigured: false,
      remoteUrlConfigured: true,
      remoteUrlTarget,
      selfLoopBlocked: false,
    };
  }

  return {
    configuredMode: 'source-only',
    databaseConfigured: false,
    remoteUrlConfigured: Boolean(remoteKnowledgeUrl),
    remoteUrlTarget,
    selfLoopBlocked,
  };
}

/**
 * Resolves authoritative portfolio knowledge for AI chat handlers.
 * Prefers the configured live source and uses the deployed portfolio data if that source fails.
 * Keeps the separate knowledge endpoint strict for authoritative consumers.
 */
export async function resolveKnowledgeForChat(options?: {
  requestHost?: string;
  incomingHop?: number;
}): Promise<KnowledgeResolutionResult> {
  if (isDatabaseConfigured()) {
    const result = await produceDirectPortfolioKnowledge();
    if (result.ok) return result;

    return produceSourceOnlyKnowledge();
  }

  const remoteKnowledgeUrl = process.env.PORTFOLIO_KNOWLEDGE_URL?.trim();
  if (remoteKnowledgeUrl && !isSelfKnowledgeUrl(remoteKnowledgeUrl, options?.requestHost)) {
    const result = await fetchRemoteKnowledge(remoteKnowledgeUrl, options?.incomingHop ?? 0);
    if (result.ok) return result;

    console.warn('Muavin is using deployed portfolio data:', result.error);
  }

  return produceSourceOnlyKnowledge();
}
