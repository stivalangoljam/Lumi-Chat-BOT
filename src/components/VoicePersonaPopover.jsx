import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  const [polledVoices, setPolledVoices] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const current = window.speechSynthesis.getVoices() || [];
      if (current.length > 0) setPolledVoices(current);
    }

    const handleClickOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        onClose?.();
      }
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

  const effectiveVoices =
    availableVoices.length > 0 ? availableVoices : polledVoices;

  const sortedVoices = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...effectiveVoices]
      .filter((v) =>
        query
          ? v.name.toLowerCase().includes(query) ||
            v.lang.toLowerCase().includes(query)
          : true
      )
      .sort((a, b) => {
        const aGoogle = a.name.toLowerCase().includes('google') ? 0 : 1;
        const bGoogle = b.name.toLowerCase().includes('google') ? 0 : 1;
        if (aGoogle !== bGoogle) return aGoogle - bGoogle;
        return `${a.lang}-${a.name}`.localeCompare(`${b.lang}-${b.name}`);
      });
  }, [effectiveVoices, search]);

  if (!isOpen) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Voice Persona & Language selector"
      className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-[24px] border border-black/[0.06] bg-white p-3.5 shadow-xl"
    >
      <div className="mb-2 flex items-center justify-between px-1.5 pt-0.5">
        <span className="font-display text-xs font-semibold uppercase tracking-wider text-[#18181B]/50">
          Voice Persona
        </span>
        {!ttsSupported && (
          <span className="text-[11px] text-amber-600">TTS unavailable</span>
        )}
      </div>

      <div className="space-y-1">
        {VOICE_PERSONAS.map((persona) => {
          const isSelected = selectedPersonaId === persona.id;
          return (
            <div
              key={persona.id}
              className={`flex items-center justify-between rounded-2xl border p-2 transition ${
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
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    isSelected
                      ? 'border-[#8B5CF6] bg-[#8B5CF6] text-white'
                      : 'border-black/15 bg-white'
                  }`}
                >
                  {isSelected && <Check className="h-2.5 w-2.5" />}
                </span>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-[#18181B]">
                      {persona.name}
                    </span>
                    <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#18181B]/65">
                      {persona.tagline}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#18181B]/55">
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
                  className="ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F4F5F7] text-[#18181B]/70 transition hover:bg-[#8B5CF6]/15 hover:text-[#8B5CF6] active:scale-[0.95]"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {ttsSupported && (
        <div className="mt-3 border-t border-black/[0.06] pt-3">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#18181B]/50">
              <Globe className="h-3 w-3" />
              Language &amp; Voice
            </span>
            {selectedVoiceURI && (
              <button
                type="button"
                onClick={() => onSelectVoiceURI?.('')}
                className="text-[11px] font-medium text-[#8B5CF6] hover:underline"
              >
                Reset
              </button>
            )}
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Hindi, Spanish, ja-JP…"
            className="mb-2 w-full rounded-xl border border-black/10 bg-[#F4F5F7] px-3 py-1.5 text-xs text-[#18181B] placeholder:text-[#18181B]/40 focus:border-[#8B5CF6] focus:bg-white focus:outline-none"
          />

          <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => {
                onSelectVoiceURI?.('');
                onPreviewPersona?.(selectedPersonaId, '');
              }}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                !selectedVoiceURI
                  ? 'bg-[#8B5CF6]/10 font-medium text-[#8B5CF6]'
                  : 'text-[#18181B]/80 hover:bg-[#F4F5F7]'
              }`}
            >
              <span>Auto (match persona &amp; browser)</span>
              {!selectedVoiceURI && <Check className="h-3.5 w-3.5 shrink-0" />}
            </button>

            {sortedVoices.map((v) => {
              const active = selectedVoiceURI === v.voiceURI;
              return (
                <button
                  key={v.voiceURI}
                  type="button"
                  onClick={() => {
                    onSelectVoiceURI?.(v.voiceURI);
                    onPreviewPersona?.(selectedPersonaId, v.voiceURI);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? 'bg-[#8B5CF6]/10 font-medium text-[#8B5CF6]'
                      : 'text-[#18181B]/80 hover:bg-[#F4F5F7]'
                  }`}
                >
                  <span className="truncate">
                    {v.name} <span className="text-[#18181B]/45">({v.lang})</span>
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
