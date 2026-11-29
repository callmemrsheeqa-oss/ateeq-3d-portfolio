import type { Request, Response } from 'express';
import { parseKnowledgeHopHeader } from '../services/knowledgeService.ts';
import {
  askMuavinAi,
  MuavinConfigError,
  MuavinDisabledError,
  MuavinKnowledgeSecretMissingError,
  MuavinKnowledgeUnavailableError,
  MuavinTimeoutError,
  MuavinUpstreamError,
  type ChatTurn,
} from '../services/muavinService.ts';

export function resolveMuavinErrorResponse(error: unknown): {
  status: number;
  body: { ok: false; code: string; error: string };
} {
  if (error instanceof MuavinDisabledError) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'MUAVIN_DISABLED',
        error: error.message,
      },
    };
  }

  if (error instanceof MuavinKnowledgeUnavailableError) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'KNOWLEDGE_UNAVAILABLE',
        error: error.message,
      },
    };
  }

  if (error instanceof MuavinKnowledgeSecretMissingError) {
    return {
      status: 500,
      body: {
        ok: false,
        code: 'MUAVIN_SECRET_NOT_CONFIGURED',
        error: error.message,
      },
    };
  }

  if (error instanceof MuavinConfigError) {
    return {
      status: 500,
      body: {
        ok: false,
        code: 'MUAVIN_WORKER_MISCONFIGURED',
        error: error.message,
      },
    };
  }

  if (error instanceof MuavinTimeoutError) {
    return {
      status: 504,
      body: {
        ok: false,
        code: 'AI_TIMEOUT',
        error: 'Muavin AI took too long to respond. Please try a shorter question.',
      },
    };
  }

  if (error instanceof MuavinUpstreamError) {
    console.error(
      'Muavin Worker upstream error:',
      error.statusCode,
      error.errorCategory,
      error.upstreamCode,
      error.message,
    );

    if (error.errorCategory === 'worker_auth') {
      return {
        status: 502,
        body: {
          ok: false,
          code: 'MUAVIN_WORKER_AUTH_FAILED',
          error:
            error.message ||
            'Unauthorized request. Valid MUAVIN_KNOWLEDGE_SECRET authentication is required.',
        },
      };
    }

    if (error.errorCategory === 'circular' || error.statusCode === 508) {
      return {
        status: 508,
        body: {
          ok: false,
          code: 'CIRCULAR_REQUEST_BLOCKED',
          error: 'Recursive knowledge request blocked.',
        },
      };
    }

    if (error.statusCode === 429) {
      return {
        status: 429,
        body: {
          ok: false,
          code: 'RATE_LIMITED',
          error: 'Muavin AI is busy right now. Please try again in a moment.',
        },
      };
    }

    if (error.statusCode === 503) {
      return {
        status: 503,
        body: {
          ok: false,
          code: 'AI_HIGH_DEMAND',
          error: 'Muavin AI is experiencing temporary high demand upstream. Please try again in a moment.',
        },
      };
    }

    if (
      error.upstreamCode === 'MISSING_GEMINI_API_KEY' ||
      error.upstreamCode === 'MISSING_GEMINI_MODEL'
    ) {
      return {
        status: 502,
        body: {
          ok: false,
          code: 'GEMINI_PROVIDER_MISCONFIGURED',
          error: error.message || 'Muavin AI provider configuration is incomplete upstream.',
        },
      };
    }

    if (error.errorCategory === 'gemini_provider') {
      return {
        status: 502,
        body: {
          ok: false,
          code: 'GEMINI_PROVIDER_ERROR',
          error: error.message || 'Upstream Gemini AI provider could not complete the request.',
        },
      };
    }

    return {
      status: error.statusCode >= 500 ? 502 : 400,
      body: {
        ok: false,
        code: 'AI_UPSTREAM_ERROR',
        error: error.message || 'Muavin AI could not complete your request right now. Please try again.',
      },
    };
  }

  console.error('Muavin AI unexpected error:', error);
  return {
    status: 502,
    body: {
      ok: false,
      code: 'AI_UPSTREAM_ERROR',
      error: 'Muavin AI could not complete your request right now. Please try again.',
    },
  };
}

export async function postAiChat(req: Request, res: Response): Promise<void> {
  const body = req.body as Record<string, unknown> | undefined;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';

  if (message.length < 1 || message.length > 800) {
    res.status(400).json({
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
    res.status(400).json({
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
    res.status(200).json({
      ok: true,
      reply: result.reply,
      model: result.model,
      knowledgeVersion: result.knowledgeVersion,
    });
  } catch (error) {
    const mapped = resolveMuavinErrorResponse(error);
    res.status(mapped.status).json(mapped.body);
  }
}
