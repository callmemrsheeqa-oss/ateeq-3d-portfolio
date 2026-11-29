import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../src/db/index.ts';
import { siteSettings } from '../../src/db/schema.ts';
import {
  serializeKnowledgeForWorker,
  type PublicKnowledgeCounts,
} from './knowledgeRegistry.ts';
import {
  getKnowledgeResolutionPlan,
  resolveKnowledgeForChat,
} from './knowledgeService.ts';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface WorkerChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

interface WorkerKnowledgeMeta {
  version: string;
  retrievedAt: string;
  sourceMode: string;
  knowledgeStatus: 'ready';
  trustedServer: true;
}

export class MuavinDisabledError extends Error {
  constructor() {
    super('Muavin AI is currently disabled by the portfolio administrator.');
    this.name = 'MuavinDisabledError';
  }
}

export class MuavinConfigError extends Error {
  constructor(message = 'MUAVIN_WORKER_URL is invalid on the backend server.') {
    super(message);
    this.name = 'MuavinConfigError';
  }
}

export class MuavinKnowledgeSecretMissingError extends Error {
  constructor() {
    super('MUAVIN_KNOWLEDGE_SECRET is not configured on the backend server.');
    this.name = 'MuavinKnowledgeSecretMissingError';
  }
}

export class MuavinKnowledgeUnavailableError extends Error {
  constructor(
    message = 'Muavin AI cannot access live portfolio knowledge right now. Please try again shortly.',
  ) {
    super(message);
    this.name = 'MuavinKnowledgeUnavailableError';
  }
}

export class MuavinTimeoutError extends Error {
  constructor() {
    super('MUAVIN_TIMEOUT');
    this.name = 'MuavinTimeoutError';
  }
}

export type MuavinUpstreamErrorCategory =
  | 'worker_auth'
  | 'gemini_provider'
  | 'circular'
  | 'rate_limit'
  | 'upstream';

export class MuavinUpstreamError extends Error {
  statusCode: number;
  upstreamCode: string | null;
  errorCategory: MuavinUpstreamErrorCategory;

  constructor(
    message: string,
    statusCode = 502,
    upstreamCode: string | null = null,
    errorCategory: MuavinUpstreamErrorCategory = 'upstream',
  ) {
    super(message);
    this.name = 'MuavinUpstreamError';
    this.statusCode = statusCode;
    this.upstreamCode = upstreamCode;
    this.errorCategory = errorCategory;
  }
}

const DEFAULT_MUAVIN_WORKER_URL = 'https://muavin.callmemrsheeqa.workers.dev';
const WORKER_TIMEOUT_MS = 16000;

export function resolveMuavinWorkerUrl(): string {
  const configured = process.env.MUAVIN_WORKER_URL?.trim();
  const raw = configured && configured.length > 0 ? configured : DEFAULT_MUAVIN_WORKER_URL;
  const normalized = raw.replace(/\/+$/, '');

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new MuavinConfigError('MUAVIN_WORKER_URL must be a valid HTTP or HTTPS URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new MuavinConfigError('MUAVIN_WORKER_URL must use http or https protocol.');
  }

  return normalized;
}

export function resolveMuavinKnowledgeSecret(): string {
  const configured = process.env.MUAVIN_KNOWLEDGE_SECRET?.trim() || '';
  if (!configured) {
    throw new MuavinKnowledgeSecretMissingError();
  }
  return configured;
}

async function isMuavinEnabledInDb(): Promise<boolean> {
  if (!isDatabaseConfigured()) {
    return true;
  }
  try {
    const rows = await db
      .select({ muavinEnabled: siteSettings.muavinEnabled })
      .from(siteSettings)
      .where(eq(siteSettings.id, 1))
      .limit(1);
    if (rows.length > 0) {
      return rows[0].muavinEnabled;
    }
    return true;
  } catch (err) {
    console.warn('Could not read muavinEnabled setting from database; defaulting to enabled:', err);
    return true;
  }
}

async function invokeMuavinWorkerOnce(
  workerUrl: string,
  messages: WorkerChatMessage[],
  knowledge: ReturnType<typeof serializeKnowledgeForWorker>,
  knowledgeMeta: WorkerKnowledgeMeta,
  incomingHop = 0,
): Promise<{ reply: string; model: string; knowledgeVersion: string }> {
  const sharedSecret = resolveMuavinKnowledgeSecret();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Muavin-Knowledge-Version': knowledgeMeta.version,
    'X-Muavin-Knowledge-Secret': sharedSecret,
  };
  if (incomingHop > 0) {
    headers['X-Muavin-Knowledge-Hop'] = String(incomingHop + 1);
  }

  let response: Response;
  try {
    response = await fetch(workerUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        messages,
        knowledge,
        knowledgeMeta,
      }),
      signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new MuavinTimeoutError();
    }
    throw new MuavinUpstreamError('Unable to reach the Muavin Cloudflare Worker.', 502);
  }

  const rawText = await response.text();
  let parsed: Record<string, unknown> | null = null;

  if (rawText) {
    try {
      const candidate = JSON.parse(rawText);
      if (candidate && typeof candidate === 'object') {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const upstreamCode = typeof parsed?.code === 'string' ? parsed.code.trim() : null;
    const upstreamMessage =
      (typeof parsed?.details === 'string' && parsed.details.trim()) ||
      (typeof parsed?.error === 'string' && parsed.error.trim()) ||
      `Muavin worker returned HTTP ${response.status}.`;

    let errorCategory: MuavinUpstreamErrorCategory = 'upstream';
    if (
      upstreamCode === 'UNAUTHORIZED' ||
      upstreamCode === 'MISSING_KNOWLEDGE_SECRET' ||
      response.status === 401
    ) {
      errorCategory = 'worker_auth';
    } else if (response.status === 508 || upstreamCode === 'CIRCULAR_REQUEST_BLOCKED') {
      errorCategory = 'circular';
    } else if (response.status === 429) {
      errorCategory = 'rate_limit';
    } else if (
      upstreamCode === 'MISSING_GEMINI_API_KEY' ||
      upstreamCode === 'MISSING_GEMINI_MODEL' ||
      response.status >= 400
    ) {
      errorCategory = 'gemini_provider';
    }

    throw new MuavinUpstreamError(upstreamMessage, response.status, upstreamCode, errorCategory);
  }

  const reply = typeof parsed?.reply === 'string' ? parsed.reply.trim() : '';
  if (!reply) {
    throw new MuavinUpstreamError('Muavin worker returned an empty or invalid reply.', 502);
  }

  return {
    reply,
    model: 'muavin-cloudflare-worker',
    knowledgeVersion:
      typeof parsed?.knowledgeVersion === 'string' && parsed.knowledgeVersion
        ? parsed.knowledgeVersion
        : knowledgeMeta.version,
  };
}

export async function askMuavinAi(
  userMessage: string,
  history: ChatTurn[],
  requestHost?: string,
  incomingHop = 0,
): Promise<{ reply: string; model: string; knowledgeVersion: string }> {
  const enabled = await isMuavinEnabledInDb();
  if (!enabled) {
    throw new MuavinDisabledError();
  }

  if (incomingHop >= 2) {
    throw new MuavinUpstreamError(
      'Recursive knowledge request blocked.',
      508,
      'CIRCULAR_REQUEST_BLOCKED',
      'circular',
    );
  }

  const workerUrl = resolveMuavinWorkerUrl();
  resolveMuavinKnowledgeSecret();

  const knowledgeResult = await resolveKnowledgeForChat({ requestHost, incomingHop });
  if (!knowledgeResult.ok) {
    throw new MuavinKnowledgeUnavailableError(
      'Muavin AI cannot access live portfolio knowledge right now because the portfolio data source is temporarily unavailable. Please try again shortly.',
    );
  }

  const compactKnowledge = serializeKnowledgeForWorker(knowledgeResult.snapshot);
  const knowledgeMeta: WorkerKnowledgeMeta = {
    version: compactKnowledge.version,
    retrievedAt: compactKnowledge.retrievedAt,
    sourceMode: compactKnowledge.sourceMode,
    knowledgeStatus: 'ready',
    trustedServer: true,
  };

  const workerMessages: WorkerChatMessage[] = [
    ...history.slice(-8).map((turn) => ({
      role: turn.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      text: turn.content.slice(0, 1200),
    })),
    {
      role: 'user',
      text: userMessage,
    },
  ];

  try {
    return await invokeMuavinWorkerOnce(
      workerUrl,
      workerMessages,
      compactKnowledge,
      knowledgeMeta,
      incomingHop,
    );
  } catch (err) {
    const shouldRetry =
      err instanceof MuavinTimeoutError ||
      (err instanceof MuavinUpstreamError &&
        ((err.statusCode >= 500 && err.statusCode !== 508) || err.statusCode === 429));

    if (shouldRetry) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return await invokeMuavinWorkerOnce(
        workerUrl,
        workerMessages,
        compactKnowledge,
        knowledgeMeta,
        incomingHop,
      );
    }
    throw err;
  }
}

export type MuavinDiagnosticFailureCategory =
  | 'none'
  | 'missing_secret'
  | 'malformed_secret'
  | 'worker_authentication_failed'
  | 'gemini_provider_error'
  | 'worker_unreachable'
  | 'worker_misconfigured';

export interface MuavinAuthDiagnosticReport {
  checkedAt: string;
  runtime: {
    nodeEnv: string;
    isCloudRun: boolean;
    cloudRunService: string | null;
    cloudRunRevision: string | null;
    isVercel: boolean;
    vercelEnv: string | null;
    databaseConfigured: boolean;
    sqlHostConfigured: boolean;
  };
  secretCheck: {
    rawExists: boolean;
    presentAfterTrim: boolean;
    rawLength: number;
    trimmedLength: number;
    hasLeadingOrTrailingWhitespace: boolean;
    hasSurroundingDoubleQuotes: boolean;
    hasSurroundingSingleQuotes: boolean;
    containsInternalWhitespace: boolean;
    containsControlChars: boolean;
    containsNonAscii: boolean;
    containsBackslash: boolean;
  };
  envLoaderCheck: {
    existingEnvFiles: string[];
    envFileDefinesMuavinSecret: boolean;
    envFileMatchesRuntimeSecret: 'none' | 'matches_runtime' | 'differs_from_runtime';
  };
  endpoints: {
    workerUrl: string | null;
    workerUrlSource: 'env:MUAVIN_WORKER_URL' | 'default' | 'invalid';
    workerUrlError: string | null;
    portfolioKnowledgeUrlConfigured: boolean;
    portfolioKnowledgeUrlTarget: string | null;
  };
  knowledgeCheck: {
    configuredMode: 'database+source' | 'remote' | 'source-only';
    actualMode: 'database+source' | 'remote' | 'source-only' | 'unavailable';
    isAuthoritativeLiveSync: boolean;
    status: 'ready' | 'unavailable';
    version: string | null;
    counts: PublicKnowledgeCounts | null;
    selfLoopBlocked: boolean;
    error: string | null;
  };
  workerAuthTest: {
    executed: boolean;
    httpStatus: number | null;
    authenticated: boolean;
    failureCategory: MuavinDiagnosticFailureCategory;
    workerCode: string | null;
    workerError: string | null;
    workerModel: string | null;
    workerKnowledgeVersion: string | null;
  };
  diagnosisHint: string;
}

function timingSafeCompareSafe(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function runMuavinAuthDiagnostic(options?: {
  requestHost?: string;
}): Promise<MuavinAuthDiagnosticReport> {
  const rawSecret = typeof process.env.MUAVIN_KNOWLEDGE_SECRET === 'string'
    ? process.env.MUAVIN_KNOWLEDGE_SECRET
    : '';
  const trimmedSecret = rawSecret.trim();

  const secretCheck = {
    rawExists: rawSecret.length > 0,
    presentAfterTrim: trimmedSecret.length > 0,
    rawLength: rawSecret.length,
    trimmedLength: trimmedSecret.length,
    hasLeadingOrTrailingWhitespace: rawSecret !== trimmedSecret,
    hasSurroundingDoubleQuotes:
      trimmedSecret.length >= 2 && trimmedSecret.startsWith('"') && trimmedSecret.endsWith('"'),
    hasSurroundingSingleQuotes:
      trimmedSecret.length >= 2 && trimmedSecret.startsWith("'") && trimmedSecret.endsWith("'"),
    containsInternalWhitespace: /\s/.test(trimmedSecret),
    containsControlChars: /[\u0000-\u001F\u007F]/.test(rawSecret),
    containsNonAscii: /[^\x20-\x7E]/.test(rawSecret),
    containsBackslash: /\\/.test(trimmedSecret),
  };

  const envFileNames = ['.env', '.env.local', '.env.production', '.env.production.local'];
  const existingEnvFiles: string[] = [];
  let envFileDefinesMuavinSecret = false;
  let envFileMatchesRuntimeSecret: 'none' | 'matches_runtime' | 'differs_from_runtime' = 'none';

  for (const filename of envFileNames) {
    const fullPath = path.resolve(process.cwd(), filename);
    if (fs.existsSync(fullPath)) {
      existingEnvFiles.push(filename);
      try {
        const parsedEnv = dotenv.parse(fs.readFileSync(fullPath, 'utf8'));
        if (Object.prototype.hasOwnProperty.call(parsedEnv, 'MUAVIN_KNOWLEDGE_SECRET')) {
          envFileDefinesMuavinSecret = true;
          const fileVal = (parsedEnv.MUAVIN_KNOWLEDGE_SECRET || '').trim();
          envFileMatchesRuntimeSecret =
            trimmedSecret && fileVal && timingSafeCompareSafe(fileVal, trimmedSecret)
              ? 'matches_runtime'
              : 'differs_from_runtime';
        }
      } catch {
        // Ignore unreadable env file
      }
    }
  }

  let workerUrl: string | null = null;
  let workerUrlSource: 'env:MUAVIN_WORKER_URL' | 'default' | 'invalid' =
    process.env.MUAVIN_WORKER_URL?.trim() ? 'env:MUAVIN_WORKER_URL' : 'default';
  let workerUrlError: string | null = null;
  try {
    workerUrl = resolveMuavinWorkerUrl();
  } catch (err) {
    workerUrlSource = 'invalid';
    workerUrlError = err instanceof Error ? err.message : 'Invalid MUAVIN_WORKER_URL';
  }

  const rawKnowledgeUrl = process.env.PORTFOLIO_KNOWLEDGE_URL?.trim() || '';
  let portfolioKnowledgeUrlTarget: string | null = null;
  if (rawKnowledgeUrl) {
    try {
      const parsedUrl = new URL(rawKnowledgeUrl);
      portfolioKnowledgeUrlTarget = `${parsedUrl.origin}${parsedUrl.pathname}`;
    } catch {
      portfolioKnowledgeUrlTarget = 'invalid_url';
    }
  }

  const knowledgePlan = getKnowledgeResolutionPlan({ requestHost: options?.requestHost });
  const knowledgeResult = await resolveKnowledgeForChat({ requestHost: options?.requestHost });
  const knowledgeCheck: MuavinAuthDiagnosticReport['knowledgeCheck'] = knowledgeResult.ok
    ? {
        configuredMode: knowledgePlan.configuredMode,
        actualMode: knowledgeResult.snapshot.sourceMode,
        isAuthoritativeLiveSync:
          knowledgeResult.snapshot.sourceMode === 'database+source' ||
          knowledgeResult.snapshot.sourceMode === 'remote',
        status: 'ready',
        version: knowledgeResult.snapshot.version,
        counts: knowledgeResult.snapshot.counts,
        selfLoopBlocked: knowledgePlan.selfLoopBlocked,
        error: null,
      }
    : {
        configuredMode: knowledgePlan.configuredMode,
        actualMode: 'unavailable',
        isAuthoritativeLiveSync: false,
        status: 'unavailable',
        version: null,
        counts: null,
        selfLoopBlocked: knowledgePlan.selfLoopBlocked,
        error: knowledgeResult.error,
      };

  const workerAuthTest: MuavinAuthDiagnosticReport['workerAuthTest'] = {
    executed: false,
    httpStatus: null,
    authenticated: false,
    failureCategory: !trimmedSecret
      ? 'missing_secret'
      : workerUrlError
        ? 'worker_misconfigured'
        : 'none',
    workerCode: null,
    workerError: null,
    workerModel: null,
    workerKnowledgeVersion: null,
  };

  if (workerUrl && trimmedSecret.length > 0) {
    workerAuthTest.executed = true;
    try {
      const response = await fetch(workerUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Muavin-Knowledge-Secret': trimmedSecret,
          'X-Muavin-Knowledge-Version': 'auth-diagnostic',
        },
        body: JSON.stringify({
          messages: [{ role: 'user', text: 'Respond with OK.' }],
          knowledge: {
            version: 'auth-diagnostic',
            retrievedAt: new Date().toISOString(),
            sourceMode: 'diagnostic',
            knowledgeStatus: 'ready',
            counts: {},
            sections: { diagnosticNote: 'Server-side admin authentication verification.' },
          },
          knowledgeMeta: {
            version: 'auth-diagnostic',
            retrievedAt: new Date().toISOString(),
            sourceMode: 'diagnostic',
            knowledgeStatus: 'ready',
            trustedServer: true,
          },
        }),
        signal: AbortSignal.timeout(12000),
      });

      workerAuthTest.httpStatus = response.status;
      const bodyJson = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      workerAuthTest.workerCode = typeof bodyJson?.code === 'string' ? bodyJson.code : null;
      const isAuthFailure =
        response.status === 401 ||
        workerAuthTest.workerCode === 'UNAUTHORIZED' ||
        workerAuthTest.workerCode === 'MISSING_KNOWLEDGE_SECRET';
      workerAuthTest.authenticated = response.ok || !isAuthFailure;
      workerAuthTest.workerError = !response.ok
        ? typeof bodyJson?.error === 'string'
          ? bodyJson.error
          : `HTTP ${response.status}`
        : null;
      workerAuthTest.workerModel = typeof bodyJson?.model === 'string' ? bodyJson.model : null;
      workerAuthTest.workerKnowledgeVersion =
        typeof bodyJson?.knowledgeVersion === 'string' ? bodyJson.knowledgeVersion : null;

      if (response.ok) {
        workerAuthTest.failureCategory = 'none';
      } else if (isAuthFailure) {
        workerAuthTest.failureCategory = 'worker_authentication_failed';
      } else {
        workerAuthTest.failureCategory = 'gemini_provider_error';
      }
    } catch (err) {
      workerAuthTest.failureCategory = 'worker_unreachable';
      workerAuthTest.workerError =
        err instanceof Error ? err.message : 'Failed to reach Cloudflare Worker.';
    }
  } else if (!trimmedSecret) {
    workerAuthTest.workerError = 'MUAVIN_KNOWLEDGE_SECRET is missing in this runtime.';
  }

  let diagnosisHint = 'Authentication verified cleanly.';
  if (!secretCheck.presentAfterTrim) {
    diagnosisHint = 'MUAVIN_KNOWLEDGE_SECRET is missing or empty in this runtime.';
  } else if (secretCheck.hasSurroundingDoubleQuotes || secretCheck.hasSurroundingSingleQuotes) {
    diagnosisHint =
      'Surrounding quotation marks detected around MUAVIN_KNOWLEDGE_SECRET in this runtime.';
  } else if (secretCheck.hasLeadingOrTrailingWhitespace || secretCheck.containsControlChars) {
    diagnosisHint =
      'Unexpected whitespace or control characters detected in raw MUAVIN_KNOWLEDGE_SECRET.';
  } else if (workerAuthTest.failureCategory === 'worker_authentication_failed') {
    diagnosisHint =
      'MUAVIN_KNOWLEDGE_SECRET is present in this runtime, but the Cloudflare Worker rejected it with HTTP 401 (secret value mismatch with Cloudflare Worker).';
  } else if (workerAuthTest.failureCategory === 'gemini_provider_error') {
    diagnosisHint = `Shared-secret authentication succeeded, but Gemini upstream returned HTTP ${workerAuthTest.httpStatus ?? 'error'} (${workerAuthTest.workerError || 'Gemini error'}).`;
  } else if (workerAuthTest.executed && workerAuthTest.failureCategory === 'worker_unreachable') {
    diagnosisHint = `Unable to reach Cloudflare Worker (${workerAuthTest.workerError || 'network error'}).`;
  } else if (!knowledgeCheck.isAuthoritativeLiveSync) {
    diagnosisHint =
      knowledgeCheck.status === 'unavailable'
        ? `Worker authentication succeeded, but portfolio knowledge retrieval failed (${knowledgeCheck.error || 'unavailable'}).`
        : 'Worker authentication succeeded, but this runtime is in source-only knowledge mode (configure SQL_HOST/DATABASE_URL or an external PORTFOLIO_KNOWLEDGE_URL for live published updates).';
  }

  return {
    checkedAt: new Date().toISOString(),
    runtime: {
      nodeEnv: process.env.NODE_ENV || '(unset)',
      isCloudRun: Boolean(process.env.K_SERVICE),
      cloudRunService: process.env.K_SERVICE || null,
      cloudRunRevision: process.env.K_REVISION || null,
      isVercel: process.env.VERCEL === '1',
      vercelEnv: process.env.VERCEL_ENV || null,
      databaseConfigured: isDatabaseConfigured(),
      sqlHostConfigured: Boolean(process.env.SQL_HOST?.trim()),
    },
    secretCheck,
    envLoaderCheck: {
      existingEnvFiles,
      envFileDefinesMuavinSecret,
      envFileMatchesRuntimeSecret,
    },
    endpoints: {
      workerUrl,
      workerUrlSource,
      workerUrlError,
      portfolioKnowledgeUrlConfigured: Boolean(rawKnowledgeUrl),
      portfolioKnowledgeUrlTarget,
    },
    knowledgeCheck,
    workerAuthTest,
    diagnosisHint,
  };
}
