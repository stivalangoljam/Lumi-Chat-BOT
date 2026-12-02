import { useSyncExternalStore } from 'react';
import { DEFAULT_MODEL_ID, getModelById } from '../config/models.js';

export const FREE_DEMO_MAX = 5;

const STORAGE_KEYS = {
  SESSIONS: 'ai_orb_sessions_v1',
  ACTIVE_SESSION_ID: 'ai_orb_active_session_v1',
  FREE_USED: 'ai_orb_free_used_v1',
  BYOK_KEY: 'ai_orb_byok_key_v1',
  MODEL_ID: 'ai_orb_model_v1',
  VOICE_PERSONA: 'ai_orb_persona_v1',
  VOICE_URI: 'ai_orb_voice_uri_v1',
};

const VALID_CATEGORIES = ['General', 'Translation', 'Coding', 'Brainstorm', 'Study'];

function safeGetItem(key, fallback = null) {
  try {
    const val = window.localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

function safeParseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function safeSetItem(key, value) {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (err?.name === 'QuotaExceededError' || err?.code === 22) {
      return false;
    }
    return false;
  }
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function inferCategory(text = '') {
  const lower = text.toLowerCase();
  if (
    lower.includes('translate') ||
    lower.includes('spanish') ||
    lower.includes('french') ||
    lower.includes('japanese') ||
    lower.includes('hindi') ||
    lower.includes('language')
  ) {
    return 'Translation';
  }
  if (
    lower.includes('code') ||
    lower.includes('react') ||
    lower.includes('javascript') ||
    lower.includes('python') ||
    lower.includes('bug') ||
    lower.includes('function') ||
    lower.includes('sql')
  ) {
    return 'Coding';
  }
  if (lower.includes('idea') || lower.includes('brainstorm') || lower.includes('name')) {
    return 'Brainstorm';
  }
  if (lower.includes('study') || lower.includes('explain') || lower.includes('quiz')) {
    return 'Study';
  }
  return 'General';
}

function sanitizeSessions(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages))
    .map((s) => ({
      id: s.id,
      title: typeof s.title === 'string' && s.title.trim() ? s.title : 'New Conversation',
      category: VALID_CATEGORIES.includes(s.category) ? s.category : 'General',
      createdAt: Number(s.createdAt) || Date.now(),
      updatedAt: Number(s.updatedAt) || Date.now(),
      messages: s.messages
        .filter((m) => m && typeof m.content === 'string')
        .map((m) => ({
          id: m.id || generateId(),
          role: m.role === 'model' ? 'model' : 'user',
          content: m.content,
          timestamp: Number(m.timestamp) || Date.now(),
          modelId: typeof m.modelId === 'string' ? m.modelId : DEFAULT_MODEL_ID,
        })),
    }));
}

function loadInitialState() {
  const sessions = sanitizeSessions(
    safeParseJson(safeGetItem(STORAGE_KEYS.SESSIONS), [])
  );
  const activeSessionId = safeGetItem(STORAGE_KEYS.ACTIVE_SESSION_ID, null);
  const rawFreeUsed = Number(safeGetItem(STORAGE_KEYS.FREE_USED, '0'));
  const freeMessagesUsed = Number.isFinite(rawFreeUsed)
    ? Math.max(0, Math.min(FREE_DEMO_MAX, rawFreeUsed))
    : 0;
  const byokKey = safeGetItem(STORAGE_KEYS.BYOK_KEY, '') || '';
  const storedModel = safeGetItem(STORAGE_KEYS.MODEL_ID, DEFAULT_MODEL_ID);
  const selectedModelId = getModelById(storedModel).id;
  const voicePersonaId = safeGetItem(STORAGE_KEYS.VOICE_PERSONA, 'nova') || 'nova';

  const selectedVoiceURI = safeGetItem(STORAGE_KEYS.VOICE_URI, '') || '';

  return {
    sessions,
    activeSessionId: sessions.some((s) => s.id === activeSessionId) ? activeSessionId : null,
    freeMessagesUsed,
    byokKey,
    selectedModelId,
    voicePersonaId,
    selectedVoiceURI,
  };
}

let state = typeof window !== 'undefined'
  ? loadInitialState()
  : {
      sessions: [],
      activeSessionId: null,
      freeMessagesUsed: 0,
      byokKey: '',
      selectedModelId: DEFAULT_MODEL_ID,
      voicePersonaId: 'nova',
      selectedVoiceURI: '',
    };

const listeners = new Set();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function persistSessionsWithQuotaGuard(sessions, protectedId) {
  let working = [...sessions];
  while (working.length > 0) {
    const ok = safeSetItem(STORAGE_KEYS.SESSIONS, JSON.stringify(working));
    if (ok) return working;
    // Prune oldest non-active session when storage quota is exceeded
    const idxToRemove = [...working]
      .reverse()
      .findIndex((s) => s.id !== protectedId);
    if (idxToRemove === -1) {
      // Last resort: trim oldest messages inside active session
      const target = working[0];
      if (target && target.messages.length > 4) {
        working[0] = { ...target, messages: target.messages.slice(-4) };
      } else {
        break;
      }
    } else {
      const actualIdx = working.length - 1 - idxToRemove;
      working.splice(actualIdx, 1);
    }
  }
  return working;
}

export const chatStore = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  getSnapshot() {
    return state;
  },

  createSession({ title = 'New Conversation', category = 'General' } = {}) {
    const now = Date.now();
    const session = {
      id: generateId(),
      title,
      category: VALID_CATEGORIES.includes(category) ? category : 'General',
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    const nextSessions = persistSessionsWithQuotaGuard(
      [session, ...state.sessions],
      session.id
    );
    safeSetItem(STORAGE_KEYS.ACTIVE_SESSION_ID, session.id);
    state = {
      ...state,
      sessions: nextSessions,
      activeSessionId: session.id,
    };
    emit();
    return session;
  },

  setActiveSession(sessionId) {
    if (sessionId === null) {
      try {
        window.localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION_ID);
      } catch {
        // Ignore
      }
      state = { ...state, activeSessionId: null };
      emit();
      return;
    }
    const exists = state.sessions.some((s) => s.id === sessionId);
    if (!exists) return;
    safeSetItem(STORAGE_KEYS.ACTIVE_SESSION_ID, sessionId);
    state = { ...state, activeSessionId: sessionId };
    emit();
  },

  deleteSession(sessionId) {
    const filtered = state.sessions.filter((s) => s.id !== sessionId);
    const nextActive =
      state.activeSessionId === sessionId ? null : state.activeSessionId;
    persistSessionsWithQuotaGuard(filtered, nextActive);
    if (nextActive === null) {
      try {
        window.localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION_ID);
      } catch {
        // Ignore
      }
    }
    state = {
      ...state,
      sessions: filtered,
      activeSessionId: nextActive,
    };
    emit();
  },

  appendMessage(sessionId, { role, content, modelId = state.selectedModelId, categoryHint }) {
    const msg = {
      id: generateId(),
      role: role === 'model' ? 'model' : 'user',
      content,
      timestamp: Date.now(),
      modelId,
    };

    const updatedSessions = state.sessions.map((session) => {
      if (session.id !== sessionId) return session;
      const isFirstUserMsg = session.messages.length === 0 && msg.role === 'user';
      const nextTitle = isFirstUserMsg
        ? content.trim().slice(0, 46) + (content.trim().length > 46 ? '…' : '')
        : session.title;
      const nextCategory =
        isFirstUserMsg && session.category === 'General'
          ? categoryHint || inferCategory(content)
          : session.category;

      return {
        ...session,
        title: nextTitle,
        category: nextCategory,
        updatedAt: Date.now(),
        messages: [...session.messages, msg],
      };
    });

    // Move updated session to top
    updatedSessions.sort((a, b) => b.updatedAt - a.updatedAt);
    const persisted = persistSessionsWithQuotaGuard(updatedSessions, sessionId);
    state = { ...state, sessions: persisted };
    emit();
    return msg;
  },

  updateMessageContent(sessionId, messageId, content) {
    const updatedSessions = state.sessions.map((session) => {
      if (session.id !== sessionId) return session;
      return {
        ...session,
        updatedAt: Date.now(),
        messages: session.messages.map((m) =>
          m.id === messageId ? { ...m, content } : m
        ),
      };
    });
    const persisted = persistSessionsWithQuotaGuard(updatedSessions, sessionId);
    state = { ...state, sessions: persisted };
    emit();
  },

  setFreeMessagesUsed(count) {
    const clamped = Math.max(0, Math.min(FREE_DEMO_MAX, Number(count) || 0));
    safeSetItem(STORAGE_KEYS.FREE_USED, String(clamped));
    state = { ...state, freeMessagesUsed: clamped };
    emit();
  },

  incrementFreeMessagesUsed() {
    this.setFreeMessagesUsed(state.freeMessagesUsed + 1);
  },

  setByokKey(key) {
    const cleaned = typeof key === 'string' ? key.trim() : '';
    if (cleaned) {
      safeSetItem(STORAGE_KEYS.BYOK_KEY, cleaned);
    } else {
      try {
        window.localStorage.removeItem(STORAGE_KEYS.BYOK_KEY);
      } catch {
        // Ignore
      }
      // Revert to demo-eligible model if removing key while on a BYOK-only model
      if (getModelById(state.selectedModelId).requiresOwnKey) {
        safeSetItem(STORAGE_KEYS.MODEL_ID, DEFAULT_MODEL_ID);
        state = {
          ...state,
          byokKey: '',
          selectedModelId: DEFAULT_MODEL_ID,
        };
        emit();
        return;
      }
    }
    state = { ...state, byokKey: cleaned };
    emit();
  },

  setSelectedModelId(modelId) {
    const valid = getModelById(modelId).id;
    safeSetItem(STORAGE_KEYS.MODEL_ID, valid);
    state = { ...state, selectedModelId: valid };
    emit();
  },

  setVoicePersonaId(personaId) {
    safeSetItem(STORAGE_KEYS.VOICE_PERSONA, personaId);
    state = { ...state, voicePersonaId: personaId };
    emit();
  },

  setSelectedVoiceURI(voiceURI) {
    const cleaned = typeof voiceURI === 'string' ? voiceURI : '';
    if (cleaned) {
      safeSetItem(STORAGE_KEYS.VOICE_URI, cleaned);
    } else {
      try {
        window.localStorage.removeItem(STORAGE_KEYS.VOICE_URI);
      } catch {}
    }
    state = { ...state, selectedVoiceURI: cleaned };
    emit();
  },
};

export function useChatStore() {
  const snapshot = useSyncExternalStore(
    chatStore.subscribe,
    chatStore.getSnapshot,
    chatStore.getSnapshot
  );

  const activeSession =
    snapshot.sessions.find((s) => s.id === snapshot.activeSessionId) || null;

  const hasByok = Boolean(snapshot.byokKey && snapshot.byokKey.trim().length > 0);
  const freeMessagesRemaining = Math.max(0, FREE_DEMO_MAX - snapshot.freeMessagesUsed);

  return {
    ...snapshot,
    activeSession,
    hasByok,
    freeMessagesRemaining,
    actions: chatStore,
  };
}