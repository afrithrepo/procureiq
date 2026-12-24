import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI processing.'
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 503;
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export interface GeminiErrorInfo {
  status: number;
  code: string;
  message: string;
}

export function classifyGeminiError(err: unknown): GeminiErrorInfo {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusCode =
    (err as { statusCode?: number; status?: number })?.statusCode ??
    (err as { status?: number })?.status ??
    502;

  if (
    rawMessage.includes('MISSING_API_KEY') ||
    rawMessage.includes('GEMINI_API_KEY is not configured')
  ) {
    return {
      status: 503,
      code: 'MISSING_API_KEY',
      message: 'AI processing requires GEMINI_API_KEY configured in Settings > Secrets.',
    };
  }
  if (
    statusCode === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('invalid api key')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message: 'The server Gemini API key appears invalid or lacks permission. Check Settings > Secrets.',
    };
  }
  if (statusCode === 429 || rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('quota')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Gemini API rate limit or quota reached. Please wait a moment and try again, or check your billing quota in Settings > Secrets.',
    };
  }
  if (statusCode === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The configured Gemini model was not found. Verify model access.',
    };
  }
  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 502,
    code: 'AI_UPSTREAM_ERROR',
    message: `Gemini API request failed: ${rawMessage.slice(0, 260)}`,
  };
}

export async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const info = classifyGeminiError(err);
      const retryable = info.status === 429 || info.status === 503 || info.status === 502;
      if (!retryable || info.code === 'MISSING_API_KEY' || info.code === 'API_KEY_INVALID' || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function extractJsonFromText(rawText: string | undefined): unknown {
  if (!rawText || !rawText.trim()) {
    throw new Error('Gemini returned an empty response.');
  }
  const trimmed = rawText.trim();
  // Strip optional markdown code fences if a model ever wraps JSON
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}
