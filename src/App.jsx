import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Code2,
  Download,
  Headphones,
  KeyRound,
  Languages,
  Lightbulb,
  MessageSquarePlus,
  Share,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Mascot3D, { MiniOrbAvatar } from './components/Mascot3D.jsx';
import UnlockModal from './components/UnlockModal.jsx';
import VoicePersonaPopover from './components/VoicePersonaPopover.jsx';
import ComposerBar from './components/ComposerBar.jsx';
import MarkdownMessage from './components/MarkdownMessage.jsx';
import { DEFAULT_MODEL_ID, getModelById } from './config/models.js';
import { streamChat } from './services/geminiClient.js';
import { FREE_DEMO_MAX, useChatStore } from './store/chatStore.js';
import { getPersonaById, useVoiceEngine } from './hooks/useVoiceEngine.js';

const QUICK_PROMPTS = [
  {
    id: 'translation',
    category: 'Translation',
    title: 'Natural Translation',
    subtitle: 'Translate & adapt tone across languages',
    prompt: 'Translate "Where can I find great local coffee around here?" into Japanese and Spanish with pronunciation tips.',
    icon: Languages,
  },
  {
    id: 'coding',
    category: 'Coding',
    title: 'Clean Code Helper',
    subtitle: 'Debug, refactor, or explain snippets',
    prompt: 'Write a clean React custom hook for debouncing a search input with TypeScript-friendly JSDoc comments.',
    icon: Code2,
  },
  {
    id: 'brainstorm',
    category: 'Brainstorm',
    title: 'Creative Brainstorm',
    subtitle: 'Fresh angles, names, and product ideas',
    prompt: 'Brainstorm 5 memorable names and taglines for a calm morning habit-tracking app.',
    icon: Lightbulb,
  },
  {
    id: 'study',
    category: 'Study',
    title: 'Explain Simply',
    subtitle: 'Break down tough concepts clearly',
    prompt: 'Explain how WebSockets differ from Server-Sent Events using an everyday analogy.',
    icon: BookOpen,
  },
];

const HISTORY_FILTERS = ['All', 'Translation', 'Coding'];

function formatTime(ts) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export default function App() {
  const {
    sessions,
    activeSession,
    byokKey,
    selectedModelId,
    voicePersonaId,
    selectedVoiceURI,
    freeMessagesUsed,
    freeMessagesRemaining,
    hasByok,
    actions,
  } = useChatStore();

  const [view, setView] = useState('welcome');
  const [composerText, setComposerText] = useState('');
  const [historyFilter, setHistoryFilter] = useState('All');
  const [isGenerating, setIsGenerating] = useState(false);
  const [happyBurst, setHappyBurst] = useState(false);
  const [chatHeadCollapsed, setChatHeadCollapsed] = useState(false);
  const [personaPopoverOpen, setPersonaPopoverOpen] = useState(false);
  const [chatError, setChatError] = useState('');
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosInstallTip, setShowIosInstallTip] = useState(false);

  const [unlockModalState, setUnlockModalState] = useState({
    open: false,
    reasonMessage: '',
    canFallbackToDefault: false,
  });

  const abortControllerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const happyTimerRef = useRef(null);
  const sendMessageRef = useRef(null);

  const isIOS =
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod/i.test(navigator.userAgent);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator?.standalone === true;
    setIsInstalled(standalone);

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallApp = useCallback(async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const result = await deferredInstallPrompt.userChoice.catch(() => null);
      if (result?.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
      }
      return;
    }
    if (isIOS) {
      setShowIosInstallTip((v) => !v);
    }
  }, [deferredInstallPrompt, isIOS]);

  const triggerHappyBurst = useCallback(() => {
    setHappyBurst(true);
    if (happyTimerRef.current) clearTimeout(happyTimerRef.current);
    happyTimerRef.current = setTimeout(() => setHappyBurst(false), 1200);
  }, []);

  const voice = useVoiceEngine({
    personaId: voicePersonaId,
    selectedVoiceURI,
    onFinalTranscript: (transcript) => {
      sendMessageRef.current?.(transcript, { fromVoice: true, clearComposer: false });
    },
  });

  const openUnlockModal = useCallback(
    (reasonMessage = '', canFallbackToDefault = false) => {
      setUnlockModalState({
        open: true,
        reasonMessage,
        canFallbackToDefault,
      });
    },
    []
  );

  const closeUnlockModal = useCallback(() => {
    setUnlockModalState((prev) => ({ ...prev, open: false }));
  }, []);

  const handleSelectModel = useCallback(
    (modelId) => {
      const modelMeta = getModelById(modelId);
      actions.setSelectedModelId(modelMeta.id);
      if (modelMeta.requiresOwnKey && !hasByok) {
        openUnlockModal(
          `${modelMeta.label} uses your own Google AI Studio key instead of the free demo.`,
          false
        );
      }
    },
    [actions, hasByok, openUnlockModal]
  );

  const handleSendMessage = useCallback(
    async (
      rawText,
      {
        fromVoice = false,
        categoryHint = null,
        forceNewSession = false,
        clearComposer = true,
      } = {}
    ) => {
      const text = (rawText ?? composerText).trim();
      if (!text || isGenerating) return;

      const activeModel = getModelById(selectedModelId);

      if (activeModel.requiresOwnKey && !hasByok) {
        if (voice.handsFree) voice.setHandsFree(false);
        openUnlockModal(
          `${activeModel.label} requires your own Google AI Studio key.`,
          true
        );
        return;
      }

      if (!hasByok && freeMessagesRemaining <= 0) {
        if (voice.handsFree) voice.setHandsFree(false);
        openUnlockModal(
          'You have reached the 5-message free demo limit. Add your own Google AI Studio key to continue unlimited.',
          false
        );
        return;
      }

      setChatError('');
      if (clearComposer) {
        setComposerText('');
      }

      let targetSession = forceNewSession ? null : activeSession;
      if (!targetSession) {
        targetSession = actions.createSession({
          category: categoryHint || 'General',
        });
        triggerHappyBurst();
      } else {
        actions.setActiveSession(targetSession.id);
      }

      setView('chat');

      const historyBeforeSend = targetSession.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      actions.appendMessage(targetSession.id, {
        role: 'user',
        content: text,
        modelId: activeModel.id,
        categoryHint,
      });

      const aiMsg = actions.appendMessage(targetSession.id, {
        role: 'model',
        content: '',
        modelId: activeModel.id,
      });

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsGenerating(true);

      const shouldAutoSpeak = fromVoice || voice.handsFree;
      if (shouldAutoSpeak) {
        voice.beginStreamingSpeech();
      } else {
        voice.stopSpeaking();
      }

      let demoMetaReceived = false;

      try {
        await streamChat({
          apiKey: hasByok ? byokKey : '',
          message: text,
          history: historyBeforeSend,
          modelId: activeModel.id,
          responseLanguage: voice.selectedVoiceLang,
          signal: controller.signal,
          onToken: (delta, fullText) => {
            actions.updateMessageContent(targetSession.id, aiMsg.id, fullText);
            if (shouldAutoSpeak) {
              voice.feedStreamingToken(delta);
            }
          },
          onMeta: (meta) => {
            if (typeof meta?.remaining === 'number') {
              demoMetaReceived = true;
              actions.setFreeMessagesUsed(FREE_DEMO_MAX - meta.remaining);
            }
          },
        });

        if (!hasByok && !demoMetaReceived) {
          actions.incrementFreeMessagesUsed();
        }

        if (shouldAutoSpeak) {
          voice.finishStreamingSpeech();
        }
      } catch (err) {
        if (shouldAutoSpeak) {
          voice.stopSpeaking();
        }

        if (err?.code === 'ABORTED') {
          return;
        }

        if (voice.handsFree) {
          voice.setHandsFree(false);
        }

        if (err?.code === 'DEMO_LIMIT_REACHED') {
          actions.setFreeMessagesUsed(FREE_DEMO_MAX);
          actions.updateMessageContent(
            targetSession.id,
            aiMsg.id,
            'Free demo limit reached. Add your own Google AI Studio API key to continue.'
          );
          openUnlockModal(err.message, false);
          return;
        }

        if (
          err?.code === 'MODEL_UNAVAILABLE' ||
          err?.code === 'INVALID_API_KEY' ||
          err?.code === 'RATE_LIMIT'
        ) {
          actions.updateMessageContent(
            targetSession.id,
            aiMsg.id,
            err.message
          );
          openUnlockModal(err.message, Boolean(err.canFallbackToDefault));
          return;
        }

        const fallbackErr = err?.message || 'Something went wrong while contacting Gemini.';
        setChatError(fallbackErr);
        actions.updateMessageContent(targetSession.id, aiMsg.id, fallbackErr);
      } finally {
        abortControllerRef.current = null;
        setIsGenerating(false);
      }
    },
    [
      activeSession,
      actions,
      byokKey,
      composerText,
      freeMessagesRemaining,
      hasByok,
      isGenerating,
      openUnlockModal,
      selectedModelId,
      triggerHappyBurst,
      voice,
    ]
  );

  useEffect(() => {
    sendMessageRef.current = handleSendMessage;
  }, [handleSendMessage]);

  const handleStopAll = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    voice.stopAll();
  }, [voice]);

  useEffect(() => {
    if (view === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [view, activeSession?.messages?.length, activeSession?.messages?.at(-1)?.content]);

  useEffect(() => {
    return () => {
      if (happyTimerRef.current) clearTimeout(happyTimerRef.current);
    };
  }, []);

  const mascotState = useMemo(() => {
    if (voice.isListening) return 'listening';
    if (isGenerating && !voice.isSpeaking) return 'thinking';
    if (voice.isSpeaking) return 'speaking';
    if (happyBurst) return 'happy';
    return 'idle';
  }, [voice.isListening, voice.isSpeaking, isGenerating, happyBurst]);

  const filteredSessions = useMemo(() => {
    const nonEmpty = sessions.filter((s) => s.messages.length > 0);
    if (historyFilter === 'All') return nonEmpty;
    return nonEmpty.filter((s) => s.category === historyFilter);
  }, [sessions, historyFilter]);

  const currentModel = getModelById(selectedModelId);
  const currentPersona = getPersonaById(voicePersonaId);
  const canShowInstallButton = !isInstalled && (Boolean(deferredInstallPrompt) || isIOS);

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#18181B]">
      {view === 'welcome' && (
        <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 py-12 text-center">
          <div className="relative mb-6 flex flex-col items-center">
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-4 py-1.5 text-sm font-medium text-[#18181B] shadow-card">
              <span className="aurora-gradient h-2 w-2 rounded-full" />
              Hello!
            </div>

            <Mascot3D
              state={mascotState}
              audioLevel={voice.audioLevel}
              onClick={triggerHappyBurst}
              className="h-64 w-64 sm:h-72 sm:w-72"
            />
          </div>

          <h1 className="font-display max-w-md text-3xl font-bold tracking-[-0.025em] text-[#18181B] sm:text-4xl">
            Your <span className="text-[#8B5CF6]">Smart Assistant</span> for Any Tasks
          </h1>

          <p className="mt-3.5 max-w-sm text-[15px] leading-relaxed text-[#18181B]/60">
            Speak naturally or type. Get instant answers, translations, code help, and ideas with a calm voice companion.
          </p>

          <button
            type="button"
            onClick={() => {
              triggerHappyBurst();
              setView('home');
            }}
            className="mt-8 inline-flex items-center gap-2.5 rounded-full bg-[#18181B] px-7 py-3.5 text-[15px] font-medium text-white shadow-card transition hover:bg-[#18181B]/90 hover:shadow-cardHover active:scale-[0.98]"
          >
            Get started
            <ArrowRight className="h-4 w-4" />
          </button>
        </main>
      )}

      {view === 'home' && (
        <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-4 pb-32 pt-6 sm:px-6">
          <header className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#18181B]/55">Hi, User</p>
              <h1 className="font-display mt-0.5 text-2xl font-bold text-[#18181B] sm:text-[28px]">
                How may I help you today?
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {canShowInstallButton && (
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-3.5 py-2 text-xs font-medium text-[#18181B] shadow-card transition hover:shadow-cardHover active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  <span>Install</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openUnlockModal('', false)}
                className="inline-flex items-center gap-2 rounded-full border border-black/[0.06] bg-white px-3.5 py-2 text-xs font-medium text-[#18181B] shadow-card transition hover:shadow-cardHover active:scale-[0.98]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#8B5CF6]" />
                <span className="hidden sm:inline">{currentModel.label}</span>
                <span className="sm:hidden">Settings</span>
              </button>
            </div>
          </header>

          {showIosInstallTip && isIOS && !isInstalled && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[#8B5CF6]/25 bg-white px-4 py-2.5 text-xs text-[#18181B]/80 shadow-card">
              <span className="flex items-center gap-2">
                <Share className="h-3.5 w-3.5 shrink-0 text-[#8B5CF6]" />
                In Safari, tap <strong>Share</strong> then <strong>Add to Home Screen</strong> to install Lumi.
              </span>
              <button
                type="button"
                onClick={() => setShowIosInstallTip(false)}
                className="font-medium text-[#8B5CF6]"
              >
                OK
              </button>
            </div>
          )}

          <section className="relative mt-6 overflow-hidden rounded-[24px] border border-black/[0.05] bg-white p-5 shadow-card sm:p-6">
            <div
              aria-hidden="true"
              className="aurora-gradient pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full opacity-[0.12] blur-2xl"
            />
            <div className="relative flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
              <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
                <button
                  type="button"
                  onClick={() => openUnlockModal('', false)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] bg-[#F4F5F7] px-3 py-1 text-xs font-medium text-[#18181B]/80 transition hover:bg-black/[0.06] active:scale-[0.98]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  {hasByok
                    ? 'Unlimited BYOK active'
                    : `${freeMessagesRemaining} free ${
                        freeMessagesRemaining === 1 ? 'message' : 'messages'
                      } left`}
                </button>

                <h2 className="font-display mt-3 text-lg font-semibold text-[#18181B] sm:text-xl">
                  Ready for voice or text chat
                </h2>
                <p className="mt-1 max-w-md text-sm text-[#18181B]/60">
                  Tap a quick prompt below, resume a past thread, or tap the mic to start talking.
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      actions.createSession({ category: 'General' });
                      triggerHappyBurst();
                      setView('chat');
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-[#18181B] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#18181B]/90 active:scale-[0.98]"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    New chat
                  </button>
                  {voice.sttSupported && voice.isSecure && (
                    <button
                      type="button"
                      onClick={() => {
                        actions.createSession({ category: 'General' });
                        setView('chat');
                        voice.setHandsFree(true);
                      }}
                      className="inline-flex items-center gap-2 rounded-full border border-black/[0.06] bg-[#F4F5F7] px-4 py-2 text-xs font-medium text-[#18181B] transition hover:bg-black/[0.07] active:scale-[0.98]"
                    >
                      <Headphones className="h-3.5 w-3.5 text-[#8B5CF6]" />
                      Hands-free voice
                    </button>
                  )}
                </div>
              </div>

              <Mascot3D
                state={mascotState}
                audioLevel={voice.audioLevel}
                onClick={triggerHappyBurst}
                className="h-36 w-36 shrink-0 sm:h-40 sm:w-40"
              />
            </div>
          </section>

          <section className="mt-7">
            <h2 className="font-display mb-3 text-sm font-semibold text-[#18181B]/75">
              Quick Prompts
            </h2>
            <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
              {QUICK_PROMPTS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      handleSendMessage(item.prompt, {
                        categoryHint: item.category,
                        forceNewSession: true,
                        clearComposer: false,
                      })
                    }
                    className="flex w-56 shrink-0 flex-col items-start rounded-[24px] border border-black/[0.05] bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-cardHover active:scale-[0.98]"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F4F5F7] text-[#18181B]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="mt-3 font-display text-sm font-semibold text-[#18181B]">
                      {item.title}
                    </span>
                    <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#18181B]/55">
                      {item.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mt-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#18181B]/75">
                Chat History
              </h2>
              <div className="flex items-center gap-1.5">
                {HISTORY_FILTERS.map((filter) => {
                  const active = historyFilter === filter;
                  return (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setHistoryFilter(filter)}
                      className={`rounded-full px-3.5 py-1 text-xs font-medium transition active:scale-[0.98] ${
                        active
                          ? 'bg-[#18181B] text-white'
                          : 'border border-black/[0.05] bg-white text-[#18181B]/65 hover:text-[#18181B]'
                      }`}
                    >
                      {filter}
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="rounded-[24px] border border-black/[0.05] bg-white p-6 text-center shadow-card">
                <p className="text-sm text-[#18181B]/55">
                  No conversations in {historyFilter === 'All' ? 'history' : historyFilter} yet.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredSessions.map((session) => {
                  const lastMsg = session.messages[session.messages.length - 1];
                  return (
                    <div
                      key={session.id}
                      className="group flex items-center justify-between gap-3 rounded-[24px] border border-black/[0.05] bg-white p-4 shadow-card transition hover:shadow-cardHover"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          actions.setActiveSession(session.id);
                          setView('chat');
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left active:scale-[0.99]"
                      >
                        <MiniOrbAvatar size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-display text-sm font-semibold text-[#18181B]">
                              {session.title}
                            </span>
                            <span className="shrink-0 rounded-full bg-[#F4F5F7] px-2 py-0.5 text-[10.5px] font-medium text-[#18181B]/60">
                              {session.category}
                            </span>
                          </div>
                          {lastMsg && (
                            <p className="mt-0.5 truncate text-xs text-[#18181B]/55">
                              {lastMsg.content}
                            </p>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => actions.deleteSession(session.id)}
                        aria-label={`Delete ${session.title}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#18181B]/35 transition hover:bg-rose-50 hover:text-rose-600 active:scale-[0.95]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#F4F5F7] via-[#F4F5F7]/90 to-transparent pb-4 pt-6">
            <div className="mx-auto max-w-3xl px-4 sm:px-6">
              <ComposerBar
                value={composerText}
                onChange={setComposerText}
                onSubmit={() =>
                  handleSendMessage(composerText, {
                    forceNewSession: true,
                    clearComposer: true,
                  })
                }
                isListening={voice.isListening}
                isGenerating={isGenerating}
                isSpeaking={voice.isSpeaking}
                handsFree={voice.handsFree}
                sttSupported={voice.sttSupported}
                isSecure={voice.isSecure}
                isIOS={voice.isIOS}
                interimTranscript={voice.interimTranscript}
                waveformBars={voice.waveformBars}
                onToggleMic={() => {
                  actions.createSession({ category: 'General' });
                  setView('chat');
                  voice.toggleListening();
                }}
                onStopAll={handleStopAll}
              />
            </div>
          </div>
        </div>
      )}

      {view === 'chat' && (
        <div className="mx-auto flex h-screen max-w-3xl flex-col px-3 sm:px-6">
          <header className="flex shrink-0 items-center justify-between gap-2 py-3.5">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  handleStopAll();
                  setView('home');
                }}
                aria-label="Back to Home"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#18181B] shadow-sm transition hover:bg-[#F4F5F7] active:scale-[0.98]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>

              <div className="min-w-0">
                <h1 className="truncate font-display text-sm font-semibold text-[#18181B]">
                  {activeSession?.title || 'New Conversation'}
                </h1>
                <p className="text-[11px] text-[#18181B]/50">
                  {currentModel.label} · {hasByok ? 'BYOK' : `${freeMessagesRemaining} free left`}
                </p>
              </div>
            </div>

            <div className="relative flex shrink-0 items-center gap-1.5">
              {voice.sttSupported && voice.isSecure && (
                <button
                  type="button"
                  onClick={voice.toggleHandsFree}
                  aria-pressed={voice.handsFree}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition active:scale-[0.98] ${
                    voice.handsFree
                      ? 'aurora-gradient aurora-glow text-white'
                      : 'border border-black/[0.06] bg-white text-[#18181B]/75 shadow-sm hover:text-[#18181B]'
                  }`}
                >
                  <Headphones className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {voice.handsFree ? 'Hands-Free On' : 'Hands-Free'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPersonaPopoverOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B]/80 shadow-sm transition hover:text-[#18181B] active:scale-[0.98]"
              >
                <Volume2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
                <span>{currentPersona.name}</span>
                {voice.selectedVoiceLang && (
                  <span className="rounded-full bg-[#8B5CF6]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#8B5CF6]">
                    {voice.selectedVoiceLang}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => openUnlockModal('', false)}
                aria-label="API Key & Model Settings"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#18181B]/75 shadow-sm transition hover:text-[#18181B] active:scale-[0.98]"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>

              <VoicePersonaPopover
                isOpen={personaPopoverOpen}
                onClose={() => setPersonaPopoverOpen(false)}
                selectedPersonaId={voicePersonaId}
                onSelectPersona={(id) => actions.setVoicePersonaId(id)}
                selectedVoiceURI={selectedVoiceURI}
                onSelectVoiceURI={(uri) => actions.setSelectedVoiceURI(uri)}
                availableVoices={voice.availableVoices}
                onPreviewPersona={(id, uri) => voice.previewPersona(id, uri)}
                ttsSupported={voice.ttsSupported}
              />
            </div>
          </header>

          <div className="shrink-0 pb-2">
            <div className="rounded-[24px] border border-black/[0.05] bg-white px-4 py-2 shadow-card">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  {chatHeadCollapsed && <MiniOrbAvatar size="sm" />}
                  <span className="text-xs font-medium text-[#18181B]/70">
                    {voice.isListening
                      ? 'Listening…'
                      : isGenerating && !voice.isSpeaking
                      ? 'Thinking…'
                      : voice.isSpeaking
                      ? `Speaking as ${currentPersona.name}…`
                      : voice.handsFree
                      ? 'Hands-free loop ready'
                      : 'Lumi is ready'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {(voice.isListening || voice.isSpeaking || voice.handsFree || isGenerating) && (
                    <button
                      type="button"
                      onClick={handleStopAll}
                      className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-100 active:scale-[0.98]"
                    >
                      <Square className="h-2.5 w-2.5 fill-current" />
                      Stop
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setChatHeadCollapsed((c) => !c)}
                    aria-label={chatHeadCollapsed ? 'Expand 3D mascot' : 'Collapse 3D mascot'}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F4F5F7] text-[#18181B]/65 transition hover:text-[#18181B] active:scale-[0.95]"
                  >
                    {chatHeadCollapsed ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronUp className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {!chatHeadCollapsed && (
                <div className="flex justify-center pb-1">
                  <Mascot3D
                    state={mascotState}
                    audioLevel={voice.audioLevel}
                    onClick={triggerHappyBurst}
                    className="h-28 w-28"
                  />
                </div>
              )}
            </div>
          </div>

          {(voice.voiceError || chatError) && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              <span>{voice.voiceError || chatError}</span>
              <button
                type="button"
                onClick={() => {
                  voice.clearVoiceError();
                  setChatError('');
                }}
                className="font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          <main className="no-scrollbar flex-1 space-y-4 overflow-y-auto py-3">
            {(!activeSession || activeSession.messages.length === 0) && (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <MiniOrbAvatar size="lg" className="mb-3" />
                <p className="font-display text-base font-semibold text-[#18181B]">
                  Start a conversation
                </p>
                <p className="mt-1 max-w-xs text-xs text-[#18181B]/55">
                  Ask a question below or turn on Hands-Free for a live back-and-forth voice chat.
                </p>
              </div>
            )}

            {activeSession?.messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2.5 ${
                    isUser ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {!isUser && <MiniOrbAvatar size="sm" className="mb-1" />}

                  <div
                    className={`max-w-[84%] px-4 py-3 sm:max-w-[78%] ${
                      isUser
                        ? 'rounded-[18px] rounded-br-[4px] border border-black/[0.05] bg-white shadow-card'
                        : 'rounded-[18px] rounded-bl-[4px] border border-black/[0.04] bg-[#FAF8F5] shadow-sm'
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed text-[#18181B]">
                        {msg.content}
                      </p>
                    ) : msg.content ? (
                      <MarkdownMessage content={msg.content} />
                    ) : (
                      <div className="flex items-center gap-1.5 py-1">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8B5CF6]/60 [animation-delay:-0.2s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#EC4899]/60 [animation-delay:-0.1s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#F97316]/60" />
                      </div>
                    )}

                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <span className="text-[10.5px] text-[#18181B]/40">
                        {formatTime(msg.timestamp)}
                      </span>

                      {!isUser && msg.content && voice.ttsSupported && (
                        <button
                          type="button"
                          onClick={() =>
                            voice.isSpeaking
                              ? voice.stopSpeaking()
                              : voice.speakText(msg.content)
                          }
                          aria-label={voice.isSpeaking ? 'Stop speaking' : 'Read aloud'}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[#18181B]/50 transition hover:bg-black/[0.05] hover:text-[#18181B]"
                        >
                          {voice.isSpeaking ? (
                            <>
                              <VolumeX className="h-3 w-3" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3 w-3" />
                              Listen
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            <div ref={messagesEndRef} />
          </main>

          <footer className="shrink-0 pb-4 pt-2">
            <ComposerBar
              value={composerText}
              onChange={setComposerText}
              onSubmit={() => handleSendMessage(composerText, { clearComposer: true })}
              isListening={voice.isListening}
              isGenerating={isGenerating}
              isSpeaking={voice.isSpeaking}
              handsFree={voice.handsFree}
              sttSupported={voice.sttSupported}
              isSecure={voice.isSecure}
              isIOS={voice.isIOS}
              interimTranscript={voice.interimTranscript}
              waveformBars={voice.waveformBars}
              onToggleMic={voice.toggleListening}
              onStopAll={handleStopAll}
            />
          </footer>
        </div>
      )}

      <UnlockModal
        isOpen={unlockModalState.open}
        onClose={closeUnlockModal}
        byokKey={byokKey}
        selectedModelId={selectedModelId}
        freeMessagesUsed={freeMessagesUsed}
        reasonMessage={unlockModalState.reasonMessage}
        canFallbackToDefault={unlockModalState.canFallbackToDefault}
        onSaveKey={(key) => actions.setByokKey(key)}
        onRemoveKey={() => actions.setByokKey('')}
        onSelectModel={handleSelectModel}
        onSwitchToDefaultModel={() => actions.setSelectedModelId(DEFAULT_MODEL_ID)}
      />
    </div>
  );
}
