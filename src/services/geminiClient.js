import { GoogleGenAI } from '@google/genai';
import { DEFAULT_MODEL_ID, getModelById } from '../config/models.js';

const BASE_SYSTEM_INSTRUCTION =
  'You are Lumi, a warm, concise, and helpful AI voice and text assistant. ' +
  'Keep spoken-friendly responses natural, clear, and well-structured without unnecessary filler.';

const MAX_HISTORY_TURNS = 20;
const MAX_OUTPUT_TOKENS = 2048;

export class GeminiClientError extends Error {
  constructor(message, { code = 'GEMINI_ERROR', status = 500, canFallbackToDefault = false } = {}) {
    super(message);
    this.name = 'GeminiClientError';
    this.code = code;
    this.status = status;
    this.canFallbackToDefault = canFallbackToDefault;
  }
}

export function classifyGeminiError(err, modelId) {
  if (err?.name === 'AbortError') {
    return new GeminiClientError('Generation stopped.', {
      code: 'ABORTED',
      status: 499,
    });
  }

  if (err instanceof GeminiClientError) {
    return err;
  }

  const msg = String(err?.message || 'Unexpected error communicating with Gemini.');
  const lower = msg.toLowerCase();
  const status = err?.status || 500;
  const isNonDefault = modelId && modelId !== DEFAULT_MODEL_ID;

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    status === 401
  ) {
    return new GeminiClientError(
      'Your Google AI Studio API key appears invalid. Please verify or replace it.',
      { code: 'INVALID_API_KEY', status: 401 }
    );
  }

  if (
    lower.includes('not found') ||
    lower.includes('is not supported') ||
    lower.includes('permission') ||
    lower.includes('paid') ||
    lower.includes('billing') ||
    status === 404 ||
    (status === 403 && isNonDefault)
  ) {
    return new GeminiClientError(
      `Model "${modelId}" is unavailable or requires a paid tier on your key. You can switch back to ${DEFAULT_MODEL_ID}.`,
      {
        code: 'MODEL_UNAVAILABLE',
        status,
        canFallbackToDefault: isNonDefault,
      }
    );
  }

  if (status === 429 || lower.includes('quota') || lower.includes('rate limit')) {
    return new GeminiClientError(
      isNonDefault
        ? `Quota or rate limit reached for "${modelId}". You can wait a moment or switch back to ${DEFAULT_MODEL_ID}.`
        : 'Rate limit reached on your API key. Please wait a few seconds and try again.',
      {
        code: 'RATE_LIMIT',
        status: 429,
        canFallbackToDefault: isNonDefault,
      }
    );
  }

  return new GeminiClientError(msg, {
    code: 'GEMINI_ERROR',
    status,
    canFallbackToDefault: isNonDefault,
  });
}

function normalizeHistory(history = []) {
  return history
    .slice(-MAX_HISTORY_TURNS)
    .filter((turn) => turn && typeof turn.content === 'string' && turn.content.trim().length > 0)
    .map((turn) => ({
      role: turn.role === 'model' || turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    }));
}

function buildSystemInstruction(responseLanguage = '') {
  if (!responseLanguage) return BASE_SYSTEM_INSTRUCTION;
  return `${BASE_SYSTEM_INSTRUCTION} The user has selected voice language "${responseLanguage}". Reply naturally in that language using its native script unless the user explicitly asks for another language.`;
}

export async function streamDemoChat({
  message,
  history = [],
  modelId = DEFAULT_MODEL_ID,
  responseLanguage = '',
  onToken,
  onMeta,
  signal,
}) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      history: history.slice(-MAX_HISTORY_TURNS).map((h) => ({
        role: h.role,
        content: h.content,
      })),
      model: modelId,
      responseLanguage,
    }),
    signal,
  });

  if (!response.ok) {
    let payload = {};
    try {
      payload = await response.json();
    } catch {
      payload = { error: `Request failed with status ${response.status}` };
    }
    throw new GeminiClientError(
      payload.error || 'Demo request failed.',
      {
        code: payload.code || (response.status === 429 ? 'DEMO_LIMIT_REACHED' : 'API_ERROR'),
        status: response.status,
      }
    );
  }

  if (!response.body) {
    throw new GeminiClientError('Streaming response body unavailable.', {
      code: 'STREAM_UNAVAILABLE',
      status: 500,
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';

    for (const rawEvent of events) {
      const lines = rawEvent.split('\n').filter((line) => line.startsWith('data:'));

      for (const line of lines) {
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;

        let data;
        try {
          data = JSON.parse(jsonStr);
        } catch {
          continue;
        }

        if (data.error) {
          throw new GeminiClientError(data.error, {
            code: data.code || 'GEMINI_ERROR',
            status: data.code === 'UPSTREAM_RATE_LIMIT' ? 429 : 500,
          });
        }

        if (typeof data.text === 'string' && data.text.length > 0) {
          fullText += data.text;
          onToken?.(data.text, fullText);
        }

        if (data.done) {
          onMeta?.({ remaining: data.remaining });
        }
      }
    }
  }

  return fullText;
}

export async function streamByokChat({
  apiKey,
  message,
  history = [],
  modelId = DEFAULT_MODEL_ID,
  responseLanguage = '',
  onToken,
  signal,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new GeminiClientError('API key is required.', {
      code: 'MISSING_API_KEY',
      status: 401,
    });
  }

  const contents = [
    ...normalizeHistory(history),
    { role: 'user', parts: [{ text: message }] },
  ];

  try {
    const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
    const stream = await ai.models.generateContentStream({
      model: modelId,
      contents,
      config: {
        systemInstruction: buildSystemInstruction(responseLanguage),
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        temperature: 0.7,
      },
    });

    let fullText = '';
    for await (const chunk of stream) {
      if (signal?.aborted) {
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      const text = typeof chunk?.text === 'function' ? chunk.text() : chunk?.text;
      if (text) {
        fullText += text;
        onToken?.(text, fullText);
      }
    }

    return fullText;
  } catch (err) {
    throw classifyGeminiError(err, modelId);
  }
}

export async function streamChat({
  apiKey,
  message,
  history = [],
  modelId = DEFAULT_MODEL_ID,
  responseLanguage = '',
  onToken,
  onMeta,
  signal,
}) {
  const modelMeta = getModelById(modelId);

  if (apiKey && apiKey.trim().length > 0) {
    return streamByokChat({
      apiKey,
      message,
      history,
      modelId: modelMeta.id,
      responseLanguage,
      onToken,
      signal,
    });
  }

  if (modelMeta.requiresOwnKey) {
    throw new GeminiClientError(
      `${modelMeta.label} requires your own Google AI Studio API key.`,
      { code: 'MODEL_REQUIRES_KEY', status: 403 }
    );
  }

  return streamDemoChat({
    message,
    history,
    modelId: DEFAULT_MODEL_ID,
    responseLanguage,
    onToken,
    onMeta,
    signal,
  });
}
