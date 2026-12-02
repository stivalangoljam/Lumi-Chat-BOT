import { GoogleGenAI } from '@google/genai';
import { Redis } from '@upstash/redis';

const DEFAULT_DEMO_MODEL = 'gemini-3.5-flash-lite';
const FREE_DEMO_LIMIT = 5;
const MAX_MESSAGE_LENGTH = 4000;
const MAX_HISTORY_TURNS = 20;
const MAX_TURN_LENGTH = 4000;
const MAX_OUTPUT_TOKENS = 1024;
const RATE_LIMIT_WINDOW_SECONDS = 60 * 60 * 24 * 30;

const BASE_SYSTEM_INSTRUCTION =
  'You are Lumi, a warm, concise, and helpful AI voice and text assistant. ' +
  'Keep spoken-friendly responses natural, clear, and well-structured without unnecessary filler.';

const memoryRateMap = new Map();

let redisClient = null;
function getRedisClient() {
  if (redisClient) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    redisClient = new Redis({ url, token });
  }
  return redisClient;
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.length > 0) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function isOriginAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;

  const configured = process.env.ALLOWED_ORIGINS;
  if (configured && configured.trim().length > 0) {
    const allowedList = configured.split(',').map((s) => s.trim()).filter(Boolean);
    return allowedList.includes(origin);
  }

  try {
    const originUrl = new URL(origin);
    const host = req.headers.host || '';
    if (originUrl.host === host) return true;
    if (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1') {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

async function checkAndIncrementRateLimit(ip) {
  const redis = getRedisClient();
  const key = `demo_limit:v1:${ip}`;

  if (redis) {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, RATE_LIMIT_WINDOW_SECONDS);
    }
    const remaining = Math.max(0, FREE_DEMO_LIMIT - count);
    return { allowed: count <= FREE_DEMO_LIMIT, count, remaining };
  }

  const now = Date.now();
  const entry = memoryRateMap.get(key);
  if (!entry || now > entry.expiresAt) {
    memoryRateMap.set(key, {
      count: 1,
      expiresAt: now + RATE_LIMIT_WINDOW_SECONDS * 1000,
    });
    return { allowed: true, count: 1, remaining: FREE_DEMO_LIMIT - 1 };
  }

  entry.count += 1;
  memoryRateMap.set(key, entry);
  return {
    allowed: entry.count <= FREE_DEMO_LIMIT,
    count: entry.count,
    remaining: Math.max(0, FREE_DEMO_LIMIT - entry.count),
  };
}

function sendJsonError(res, status, code, message, extra = {}) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message, code, ...extra }));
}

function validateAndNormalizePayload(body) {
  if (!body || typeof body !== 'object') {
    return { error: 'Request body must be a JSON object.' };
  }

  const { message, history = [], model, responseLanguage = '' } = body;

  if (model && model !== DEFAULT_DEMO_MODEL) {
    return {
      error: `Free demo only supports ${DEFAULT_DEMO_MODEL}. Please add your own API key to use ${model}.`,
      status: 403,
      code: 'MODEL_REQUIRES_KEY',
    };
  }

  if (typeof message !== 'string' || message.trim().length === 0) {
    return { error: 'Message must be a non-empty string.' };
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    return {
      error: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
      status: 413,
      code: 'MESSAGE_TOO_LONG',
    };
  }

  if (!Array.isArray(history)) {
    return { error: 'History must be an array.' };
  }

  if (history.length > MAX_HISTORY_TURNS) {
    return {
      error: `History cannot exceed ${MAX_HISTORY_TURNS} turns.`,
      status: 400,
      code: 'HISTORY_TOO_LONG',
    };
  }

  const contents = [];
  for (const turn of history) {
    if (!turn || typeof turn !== 'object') {
      return { error: 'Each history turn must be an object.' };
    }
    const role = turn.role === 'model' || turn.role === 'assistant' ? 'model' : 'user';
    const text = typeof turn.content === 'string' ? turn.content : '';
    if (!text.trim()) continue;
    contents.push({
      role,
      parts: [{ text: text.slice(0, MAX_TURN_LENGTH) }],
    });
  }

  contents.push({
    role: 'user',
    parts: [{ text: message.trim() }],
  });

  const safeLang =
    typeof responseLanguage === 'string' && /^[a-zA-Z0-9-]{2,20}$/.test(responseLanguage.trim())
      ? responseLanguage.trim()
      : '';

  return { contents, safeLang };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJsonError(res, 405, 'METHOD_NOT_ALLOWED', 'Only POST requests are allowed.');
  }

  if (!isOriginAllowed(req)) {
    return sendJsonError(res, 403, 'FORBIDDEN_ORIGIN', 'Origin is not allowed.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJsonError(
      res,
      500,
      'SERVER_CONFIG_ERROR',
      'Server GEMINI_API_KEY is not configured.'
    );
  }

  let parsedBody = req.body;
  if (typeof parsedBody === 'string') {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      return sendJsonError(res, 400, 'INVALID_JSON', 'Invalid JSON body.');
    }
  }

  const validation = validateAndNormalizePayload(parsedBody);
  if (validation.error) {
    return sendJsonError(
      res,
      validation.status || 400,
      validation.code || 'BAD_REQUEST',
      validation.error
    );
  }

  const ip = getClientIp(req);
  let rateStatus;
  try {
    rateStatus = await checkAndIncrementRateLimit(ip);
  } catch {
    return sendJsonError(
      res,
      500,
      'RATE_LIMIT_CHECK_FAILED',
      'Unable to verify demo usage limit.'
    );
  }

  res.setHeader('X-RateLimit-Limit', String(FREE_DEMO_LIMIT));
  res.setHeader('X-RateLimit-Remaining', String(rateStatus.remaining));

  if (!rateStatus.allowed) {
    return sendJsonError(
      res,
      429,
      'DEMO_LIMIT_REACHED',
      'You have used all 5 free demo messages. Add your own Google AI Studio API key to keep chatting with zero limits!',
      { remaining: 0 }
    );
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });

  const systemInstruction = validation.safeLang
    ? `${BASE_SYSTEM_INSTRUCTION} The user has selected voice language "${validation.safeLang}". Reply naturally in that language using its native script unless the user explicitly asks for another language.`
    : BASE_SYSTEM_INSTRUCTION;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const stream = await ai.models.generateContentStream({
      model: DEFAULT_DEMO_MODEL,
      contents: validation.contents,
      config: {
        systemInstruction,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.7,
      },
    });

    for await (const chunk of stream) {
      const text = typeof chunk?.text === 'function' ? chunk.text() : chunk?.text;
      if (text) {
        res.write(`data: ${JSON.stringify({ text })}\n\n`);
      }
    }

    res.write(
      `data: ${JSON.stringify({ done: true, remaining: rateStatus.remaining })}\n\n`
    );
    res.end();
  } catch (err) {
    const status = err?.status || err?.code || 500;
    const rawMsg = err?.message || 'Gemini streaming failed.';
    const friendly =
      status === 429
        ? 'The demo service is experiencing high traffic right now. Please wait a moment or add your own API key.'
        : rawMsg;

    res.write(
      `data: ${JSON.stringify({
        error: friendly,
        code: status === 429 ? 'UPSTREAM_RATE_LIMIT' : 'GEMINI_ERROR',
      })}\n\n`
    );
    res.end();
  }
}
