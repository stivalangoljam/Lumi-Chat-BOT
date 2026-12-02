import React, { useRef } from 'react';
import { ArrowUp, Mic, MicOff, Square } from 'lucide-react';

export default function ComposerBar({
  value,
  onChange,
  onSubmit,
  isListening,
  isGenerating,
  isSpeaking,
  handsFree,
  sttSupported,
  isSecure,
  interimTranscript,
  waveformBars = [],
  onToggleMic,
  onStopAll,
  placeholder = 'Ask anything, or tap the mic…',
}) {
  const inputRef = useRef(null);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !isGenerating) {
        onSubmit?.();
      }
    }
  };

  const showVoiceUnsupportedNotice = !sttSupported || !isSecure;
  const showStopButton = isGenerating || isSpeaking || handsFree;

  return (
    <div className="w-full">
      {/* Text-only fallback notice when SpeechRecognition or HTTPS is unavailable */}
      {showVoiceUnsupportedNotice && (
        <div className="mb-2 flex items-center justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.05] bg-white/90 px-3 py-1 text-[11.5px] text-[#18181B]/60 shadow-sm">
            <MicOff className="h-3 w-3" />
            {!isSecure
              ? 'Voice requires HTTPS — text mode active'
              : 'Voice input unsupported in this browser — text mode active'}
          </span>
        </div>
      )}

      {/* Live Waveform Overlay Pill while Recording */}
      {isListening && (
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-full border border-[#EC4899]/25 bg-white px-4 py-2 shadow-card">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="aurora-gradient h-2.5 w-2.5 shrink-0 animate-pulse rounded-full" />
            <span className="truncate text-xs font-medium text-[#18181B]/75">
              {interimTranscript || 'Listening… speak now'}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="flex h-6 shrink-0 items-center gap-[3px]"
          >
            {waveformBars.map((level, idx) => (
              <span
                key={idx}
                style={{ height: `${Math.round(Math.max(18, level * 100))}%` }}
                className="aurora-gradient w-[3px] rounded-full transition-[height] duration-75"
              />
            ))}
          </div>
        </div>
      )}

      {/* Floating Bottom Composer Pill */}
      <div className="flex items-end gap-2 rounded-[28px] border border-black/[0.06] bg-white p-2 shadow-composer">
        <textarea
          ref={inputRef}
          rows={1}
          value={value}
          onChange={(e) => {
            onChange?.(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`;
          }}
          onKeyDown={handleKeyDown}
          placeholder={isListening ? 'Listening to your voice…' : placeholder}
          className="max-h-32 min-h-[42px] flex-1 resize-none bg-transparent px-3.5 py-2.5 text-[14.5px] text-[#18181B] placeholder:text-[#18181B]/40 focus:outline-none"
        />

        <div className="flex items-center gap-1.5 pb-0.5 pr-0.5">
          {showStopButton && (
            <button
              type="button"
              onClick={onStopAll}
              aria-label="Stop response or voice"
              title="Stop"
              className="flex h-10 items-center gap-1.5 rounded-full bg-rose-50 px-3.5 text-xs font-medium text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-100 active:scale-[0.98]"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          )}

          {!showVoiceUnsupportedNotice && (
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={isListening ? 'Stop listening' : 'Start voice input'}
              title={isListening ? 'Stop listening' : 'Speak'}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition active:scale-[0.98] ${
                isListening
                  ? 'aurora-gradient aurora-glow text-white'
                  : 'bg-[#F4F5F7] text-[#18181B]/75 hover:bg-black/[0.08] hover:text-[#18181B]'
              }`}
            >
              <Mic className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            disabled={!value.trim() || isGenerating}
            onClick={() => {
              if (inputRef.current) {
                inputRef.current.style.height = 'auto';
              }
              onSubmit?.();
            }}
            aria-label="Send message"
            className={`flex h-10 w-10 items-center justify-center rounded-full transition active:scale-[0.98] ${
              value.trim() && !isGenerating
                ? 'bg-[#18181B] text-white hover:bg-[#18181B]/90'
                : 'cursor-not-allowed bg-[#F4F5F7] text-[#18181B]/25'
            }`}
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
