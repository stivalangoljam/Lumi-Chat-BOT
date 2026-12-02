import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_MODEL_ID, MODELS } from '../config/models.js';
import { FREE_DEMO_MAX } from '../store/chatStore.js';

export default function UnlockModal({
  isOpen,
  onClose,
  byokKey,
  selectedModelId,
  freeMessagesUsed,
  reasonMessage,
  canFallbackToDefault,
  onSaveKey,
  onRemoveKey,
  onSelectModel,
  onSwitchToDefaultModel,
}) {
  const [draftKey, setDraftKey] = useState(byokKey || '');
  const [showKey, setShowKey] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [keyError, setKeyError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDraftKey(byokKey || '');
      setSavedFeedback(false);
      setKeyError('');
    }
  }, [isOpen, byokKey]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const hasSavedKey = Boolean(byokKey && byokKey.trim().length > 0);
  const remaining = Math.max(0, FREE_DEMO_MAX - freeMessagesUsed);

  const handleSave = (e) => {
    e.preventDefault();
    const cleaned = draftKey.trim();
    if (!cleaned) {
      setKeyError('Please paste a valid Google AI Studio API key.');
      return;
    }
    if (cleaned.length < 16) {
      setKeyError('That key looks too short. Double-check your Google AI Studio key.');
      return;
    }
    setKeyError('');
    onSaveKey?.(cleaned);
    setSavedFeedback(true);
    setTimeout(() => {
      setSavedFeedback(false);
      onClose?.();
    }, 650);
  };

  const handleRemove = () => {
    setDraftKey('');
    setKeyError('');
    onRemoveKey?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unlock-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="relative w-full max-w-md rounded-[24px] border border-black/5 bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F5F7] text-[#18181B]/70 transition hover:bg-black/10 hover:text-[#18181B] active:scale-[0.98]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="mb-5 flex items-start gap-3 pr-8">
          <div className="aurora-gradient aurora-glow flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2
              id="unlock-modal-title"
              className="font-display text-lg font-semibold text-[#18181B]"
            >
              {hasSavedKey ? 'API Key & Model Settings' : 'Unlock Unlimited Access'}
            </h2>
            <p className="mt-0.5 text-sm text-[#18181B]/60">
              {hasSavedKey
                ? 'BYOK active — requests go straight from your browser to Gemini.'
                : `${remaining} of ${FREE_DEMO_MAX} free demo messages remaining.`}
            </p>
          </div>
        </div>

        {/* Optional contextual notice or model fallback prompt */}
        {reasonMessage && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs text-amber-900">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="flex-1">
                <p className="leading-relaxed">{reasonMessage}</p>
                {canFallbackToDefault && (
                  <button
                    type="button"
                    onClick={() => {
                      onSwitchToDefaultModel?.();
                      onClose?.();
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-medium text-[#18181B] shadow-sm ring-1 ring-black/10 transition hover:bg-[#F4F5F7] active:scale-[0.98]"
                  >
                    Switch back to {DEFAULT_MODEL_ID}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Model Selector */}
        <div className="mb-5">
          <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-[#18181B]/50">
            Gemini Model
          </label>
          <div className="space-y-2">
            {MODELS.map((model) => {
              const isSelected = selectedModelId === model.id;
              const lockedByDemo = model.requiresOwnKey && !hasSavedKey && !draftKey.trim();
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => onSelectModel?.(model.id)}
                  className={`flex w-full items-start justify-between rounded-2xl border p-3 text-left transition active:scale-[0.99] ${
                    isSelected
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/[0.05]'
                      : 'border-black/5 bg-[#F4F5F7]/70 hover:bg-[#F4F5F7]'
                  }`}
                >
                  <div className="pr-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#18181B]">
                        {model.label}
                      </span>
                      {model.requiresOwnKey && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#18181B]/5 px-2 py-0.5 text-[11px] font-medium text-[#18181B]/70">
                          {lockedByDemo && <Lock className="h-2.5 w-2.5" />}
                          Own key
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#18181B]/55">
                      {model.description}
                    </p>
                  </div>
                  <span
                    className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 transition ${
                      isSelected
                        ? 'border-[#8B5CF6] bg-[#8B5CF6] shadow-[inset_0_0_0_3px_#fff]'
                        : 'border-[#18181B]/20'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* BYOK Key Form */}
        <form onSubmit={handleSave} className="space-y-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="byok-key-input"
              className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[#18181B]/50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Google AI Studio Key
            </label>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#8B5CF6] hover:underline"
            >
              Get a free key
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="relative">
            <input
              id="byok-key-input"
              type={showKey ? 'text' : 'password'}
              value={draftKey}
              onChange={(e) => {
                setDraftKey(e.target.value);
                setKeyError('');
              }}
              placeholder="AIzaSy..."
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-2xl border border-black/10 bg-[#F4F5F7] py-3 pl-4 pr-11 font-mono text-sm text-[#18181B] placeholder:text-[#18181B]/35 focus:border-[#8B5CF6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/20"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-[#18181B]/50 hover:bg-black/5 hover:text-[#18181B]"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {keyError && (
            <p className="text-xs font-medium text-rose-600">{keyError}</p>
          )}

          <p className="rounded-xl bg-[#F4F5F7] px-3 py-2 text-[11px] leading-relaxed text-[#18181B]/60">
            Your key stays strictly in your browser&apos;s{' '}
            <code className="font-mono text-[10px]">localStorage</code> and connects
            directly to Google Gemini—never stored on our servers.
          </p>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#18181B] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#18181B]/90 active:scale-[0.98]"
            >
              {savedFeedback ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Saved
                </>
              ) : hasSavedKey ? (
                'Update key'
              ) : (
                'Save key & unlock'
              )}
            </button>

            {hasSavedKey && (
              <button
                type="button"
                onClick={handleRemove}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 transition hover:bg-rose-100 active:scale-[0.98]"
              >
                <Trash2 className="h-4 w-4" />
                Remove key
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}