import React, { useEffect, useMemo, useRef } from 'react';
import { Check, Globe, Volume2 } from 'lucide-react';
import { VOICE_PERSONAS } from '../hooks/useVoiceEngine.js';

export default function VoicePersonaPopover({
  isOpen,
  onClose,
  selectedPersonaId,
  onSelectPersona,
  selectedVoiceURI = '',
  onSelectVoiceURI,
  availableVoices = [],
  onPreviewPersona,
  ttsSupported,
}) {
  const panelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) onClose?.();
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, onClose]);

  const sortedVoices = useMemo(() => {
    return [...availableVoices].sort((a, b) => {
      const aG = a.name.toLowerCase().includes('google') ? 0 : 1;
      const bG = b.name.toLowerCase().includes('google') ? 0 : 1;
      if (aG !== bG) return aG - bG;
      return `${a.lang}-${a.name}`.localeCompare(`${b.lang}-${b.name}`);
    });
  }, [availableVoices]);

  if (!isOpen) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Voice Persona & Language selector"
      className="absolute right-0 top-full z-40 mt-2 w-80 rounded-[24px] border border-black/[0.06] bg-white p-3.5 shadow-xl"
    >
      <div className="mb-2 flex items-center justify-between px-1.5 pt-0.5">
        <span className="font-display text-xs font-semibold uppercase tracking-wider text-[#18181B]/50">
          Voice Persona
        </span>
        {!ttsSupported && (
          <span className="text-[11px] text-amber-600">TTS unavailable</span>
        )}
      </div>

      <div className="space-y-1.5">
        {VOICE_PERSONAS.map((persona) => {
          const isSelected = selectedPersonaId === persona.id;
          return (
            <div
              key={persona.id}
              className={`flex items-center justify-between rounded-2xl border p-2.5 transition ${
                isSelected
                  ? 'border-[#8B5CF6]/40 bg-[#8B5CF6]/[0.06]'
                  : 'border-transparent hover:bg-[#F4F5F7]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectPersona?.(persona.id)}
                className="flex flex-1 items-center gap-2.5 text-left active:scale-[0.99]"
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    isSelected
                      ? 'border-[#8B5CF6] bg-[#8B5CF6] text-white'
                      : 'border-black/15 bg-white'
                  }`}
                >
                  {isSelected && <Check className="h-3 w-3" />}
                </span>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-[#18181B]">
                      {persona.name}
                    </span>
                    <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#18181B]/65">
                      {persona.tagline}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#18181B]/55">
                    {persona.description}
                  </p>
                </div>
              </button>

              {ttsSupported && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPersona?.(persona.id);
                    onPreviewPersona?.(persona.id, selectedVoiceURI);
                  }}
                  aria-label={`Preview ${persona.name}`}
                  title={`Preview ${persona.name}`}
                  className="ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F5F7] text-[#18181B]/70 transition hover:bg-[#8B5CF6]/15 hover:text-[#8B5CF6] active:scale-[0.95]"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {ttsSupported && sortedVoices.length > 0 && (
        <div className="mt-3 border-t border-black/[0.06] pt-3">
          <label
            htmlFor="system-voice-select"
            className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#18181B]/50"
          >
            <Globe className="h-3 w-3" />
            Language &amp; System Voice
          </label>
          <div className="flex items-center gap-1.5">
            <select
              id="system-voice-select"
              value={selectedVoiceURI}
              onChange={(e) => {
                const uri = e.target.value;
                onSelectVoiceURI?.(uri);
                onPreviewPersona?.(selectedPersonaId, uri);
              }}
              className="w-full truncate rounded-xl border border-black/10 bg-[#F4F5F7] px-3 py-2 text-xs text-[#18181B] focus:border-[#8B5CF6] focus:bg-white focus:outline-none"
            >
              <option value="">Auto (match persona &amp; browser)</option>
              {sortedVoices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
          <p className="mt-1.5 px-1 text-[11px] text-[#18181B]/50">
            Mic recognition switches to selected voice language.
          </p>
        </div>
      )}
    </div>
  );
}