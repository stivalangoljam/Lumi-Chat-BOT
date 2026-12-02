import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export const VOICE_PERSONAS = [
  {
    id: 'nova',
    name: 'Nova',
    tagline: 'Cheerful',
    description: 'Warm, expressive, and upbeat',
    pitch: 1.12,
    rate: 1.03,
    genderHint: 'female',
    nameHints: ['samantha', 'victoria', 'aria', 'jenny', 'zira', 'google us english', 'karen', 'moira'],
  },
  {
    id: 'atlas',
    name: 'Atlas',
    tagline: 'Calm',
    description: 'Steady, composed, and reassuring',
    pitch: 0.88,
    rate: 0.94,
    genderHint: 'male',
    nameHints: ['daniel', 'alex', 'guy', 'david', 'ryan', 'google uk english male', 'fred', 'oliver'],
  },
  {
    id: 'echo',
    name: 'Echo',
    tagline: 'Energetic',
    description: 'Crisp, fast-paced, and lively',
    pitch: 1.05,
    rate: 1.13,
    genderHint: 'female',
    nameHints: ['ava', 'allison', 'susan', 'libby', 'serena', 'google uk english female', 'tessa'],
  },
  {
    id: 'pixel',
    name: 'Pixel',
    tagline: 'Soft Robotic',
    description: 'Gentle synthetic mascot tone',
    pitch: 1.24,
    rate: 0.98,
    genderHint: 'neutral',
    nameHints: ['zarvox', 'trinoids', 'albert', 'kathy', 'hazel', 'fiona', 'google'],
  },
];

export function getPersonaById(personaId) {
  return VOICE_PERSONAS.find((p) => p.id === personaId) || VOICE_PERSONAS[0];
}

export function stripMarkdownForSpeech(rawText = '') {
  if (!rawText) return '';
  return rawText
    .replace(/```[\s\S]*?```/g, ' I have shared a code snippet in the chat. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')
    .replace(/!\[([^\]]*)\]\((?:[^)]+)\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>|\*|-|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function splitIntoSentences(text = '') {
  const cleaned = stripMarkdownForSpeech(text);
  if (!cleaned) return [];

  const rawSentences = cleaned
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= 180) {
      chunks.push(sentence);
      continue;
    }
    const parts = sentence.split(/(?<=[,;:])\s+/);
    let current = '';
    for (const part of parts) {
      if ((current + ' ' + part).trim().length > 180 && current) {
        chunks.push(current.trim());
        current = part;
      } else {
        current = (current + ' ' + part).trim();
      }
    }
    if (current) chunks.push(current.trim());
  }

  return chunks;
}

function selectVoiceForPersona(voices, persona, preferredVoiceURI = '') {
  if (!voices || voices.length === 0) return null;

  if (preferredVoiceURI) {
    const exact = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (exact) return exact;
  }

  const userLang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
  const langPrefix = userLang.split('-')[0].toLowerCase();

  const langMatched = voices.filter((v) =>
    v.lang?.toLowerCase().startsWith(langPrefix)
  );
  const englishVoices = voices.filter((v) =>
    v.lang?.toLowerCase().startsWith('en')
  );
  const pool =
    langMatched.length > 0
      ? langMatched
      : englishVoices.length > 0
      ? englishVoices
      : voices;

  for (const hint of persona.nameHints) {
    const found = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (found) return found;
  }

  if (persona.genderHint === 'female') {
    const female = pool.find((v) =>
      /(female|woman|girl|samantha|victoria|karen|zira|aria|jenny)/i.test(v.name)
    );
    if (female) return female;
  } else if (persona.genderHint === 'male') {
    const male = pool.find((v) =>
      /(male|man|boy|daniel|alex|david|guy|ryan|mark)/i.test(v.name)
    );
    if (male) return male;
  }

  const localVoice = pool.find((v) => v.localService) || pool[0];
  return localVoice || voices[0];
}

function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
}

const BAR_COUNT = 14;
const IDLE_BARS = Array(BAR_COUNT).fill(0.12);

export function useVoiceEngine({
  personaId = 'nova',
  selectedVoiceURI = '',
  onFinalTranscript,
  onVoiceError,
} = {}) {
  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const sttSupported = Boolean(SpeechRecognitionCtor);
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;
  const isSecure =
    typeof window !== 'undefined' ? window.isSecureContext !== false : true;
  const isIOS =
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod/i.test(navigator.userAgent);

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [handsFree, setHandsFreeState] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [waveformBars, setWaveformBars] = useState(IDLE_BARS);
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState('');

  const personaIdRef = useRef(personaId);
  const selectedVoiceURIRef = useRef(selectedVoiceURI);
  const voicesRef = useRef(voices);
  const handsFreeRef = useRef(false);
  const isListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const discardTranscriptRef = useRef(false);
  const ttsUnlockedRef = useRef(false);
  const onFinalTranscriptRef = useRef(onFinalTranscript);
  const onVoiceErrorRef = useRef(onVoiceError);

  const recognitionRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafIdRef = useRef(null);
  const speechPulseRef = useRef(0);

  const speechQueueRef = useRef([]);
  const isProcessingQueueRef = useRef(false);
  const streamSentenceBufferRef = useRef('');
  const streamPendingCompleteRef = useRef(false);
  const consecutiveErrorsRef = useRef(0);
  const handsFreeTimerRef = useRef(null);
  const speakDelayTimerRef = useRef(null);
  const activeUtteranceRef = useRef(null);

  const getFreshVoices = useCallback(() => {
    if (!ttsSupported) return [];
    const live = window.speechSynthesis.getVoices() || [];
    if (live.length > 0) {
      voicesRef.current = live;
      return live;
    }
    return voicesRef.current;
  }, [ttsSupported]);

  useEffect(() => {
    personaIdRef.current = personaId;
  }, [personaId]);

  useEffect(() => {
    selectedVoiceURIRef.current = selectedVoiceURI;
  }, [selectedVoiceURI]);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onVoiceErrorRef.current = onVoiceError;
  }, [onVoiceError]);

  useEffect(() => {
    if (!ttsSupported) return;

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      voicesRef.current = list;
      setVoices(list);
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [ttsSupported]);

  const selectedVoiceLang = useMemo(() => {
    if (!selectedVoiceURI) return '';
    const list = voices.length > 0 ? voices : getFreshVoices();
    return list.find((v) => v.voiceURI === selectedVoiceURI)?.lang || '';
  }, [selectedVoiceURI, voices, getFreshVoices]);

  const reportError = useCallback((msg, { exitHandsFree = false } = {}) => {
    setVoiceError(msg);
    onVoiceErrorRef.current?.(msg);
    if (exitHandsFree) {
      handsFreeRef.current = false;
      setHandsFreeState(false);
    }
  }, []);

  const clearVoiceError = useCallback(() => {
    setVoiceError('');
  }, []);

  const stopWaveformMonitor = useCallback(() => {
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    speechPulseRef.current = 0;
    setAudioLevel(0);
    setWaveformBars(IDLE_BARS);
  }, []);

  const startWaveformMonitor = useCallback(() => {
    if (isMobileDevice()) {
      const animateMobileBars = (now) => {
        if (!isListeningRef.current) return;
        const t = now * 0.006;
        speechPulseRef.current = Math.max(0.15, speechPulseRef.current * 0.94);
        const amp = speechPulseRef.current;
        setAudioLevel(amp);
        const bars = Array.from({ length: BAR_COUNT }, (_, idx) => {
          const wave = 0.5 + 0.5 * Math.sin(t + idx * 0.65);
          return Math.max(0.14, Math.min(1, 0.16 + wave * amp * 0.85));
        });
        setWaveformBars(bars);
        rafIdRef.current = requestAnimationFrame(animateMobileBars);
      };
      rafIdRef.current = requestAnimationFrame(animateMobileBars);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((stream) => {
        if (!isListeningRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        mediaStreamRef.current = stream;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;

        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (!analyserRef.current || !isListeningRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);

          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / (dataArray.length * 255);
          const normalizedLevel = Math.min(1, avg * 2.4);
          setAudioLevel(normalizedLevel);

          const bars = [];
          const step = Math.max(1, Math.floor(dataArray.length / BAR_COUNT));
          for (let b = 0; b < BAR_COUNT; b++) {
            const val = dataArray[Math.min(dataArray.length - 1, b * step)] / 255;
            bars.push(Math.max(0.12, Math.min(1, val * 1.65)));
          }
          setWaveformBars(bars);

          rafIdRef.current = requestAnimationFrame(tick);
        };

        rafIdRef.current = requestAnimationFrame(tick);
      })
      .catch(() => {});
  }, []);

  const cleanupRecognitionState = useCallback(() => {
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    recognitionRef.current = null;
    stopWaveformMonitor();
  }, [stopWaveformMonitor]);

  const stopListening = useCallback(
    ({ discard = false } = {}) => {
      discardTranscriptRef.current = discard;
      isListeningRef.current = false;
      setIsListening(false);
      stopWaveformMonitor();

      if (recognitionRef.current) {
        try {
          if (discard) {
            recognitionRef.current.onresult = null;
            recognitionRef.current.onerror = null;
            recognitionRef.current.onend = null;
            recognitionRef.current.abort();
            recognitionRef.current = null;
            setInterimTranscript('');
          } else {
            recognitionRef.current.stop();
          }
        } catch {
          cleanupRecognitionState();
        }
      } else {
        setInterimTranscript('');
      }
    },
    [cleanupRecognitionState, stopWaveformMonitor]
  );

  const unlockMobileTTS = useCallback(() => {
    if (!ttsSupported) return;
    try {
      window.speechSynthesis.resume?.();
      if (!ttsUnlockedRef.current && !window.speechSynthesis.speaking) {
        const silent = new SpeechSynthesisUtterance(' ');
        silent.volume = 0;
        silent.rate = 10;
        window.speechSynthesis.speak(silent);
        ttsUnlockedRef.current = true;
      }
    } catch {
      // Ignore
    }
  }, [ttsSupported]);

  const startListening = useCallback(() => {
    if (!sttSupported) {
      reportError(
        isIOS
          ? 'Hands-free mic on iPhone/iPad requires Safari (or use the mic on your iOS keyboard).'
          : 'Voice input is unavailable in this browser. Try Chrome, Edge, or Safari.',
        { exitHandsFree: true }
      );
      return;
    }

    if (!isSecure) {
      reportError('Voice input requires a secure HTTPS connection.', {
        exitHandsFree: true,
      });
      return;
    }

    unlockMobileTTS();

    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }

    if (isSpeakingRef.current) {
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
      speechQueueRef.current = [];
      isProcessingQueueRef.current = false;
      isSpeakingRef.current = false;
      setIsSpeaking(false);
    }

    if (isListeningRef.current) {
      return;
    }

    clearVoiceError();
    discardTranscriptRef.current = false;

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    const freshVoices = getFreshVoices();
    const preferredVoice = selectedVoiceURIRef.current
      ? freshVoices.find((v) => v.voiceURI === selectedVoiceURIRef.current)
      : null;

    recognition.lang =
      preferredVoice?.lang ||
      (typeof navigator !== 'undefined' && navigator.language) ||
      'en-US';

    let finalizedText = '';
    let latestInterimText = '';
    let submitted = false;

    recognition.onstart = () => {
      isListeningRef.current = true;
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }

      if (finalChunk) {
        finalizedText = `${finalizedText} ${finalChunk}`.trim();
        consecutiveErrorsRef.current = 0;
      }
      if (interim) {
        latestInterimText = interim.trim();
        consecutiveErrorsRef.current = 0;
      }

      speechPulseRef.current = 0.85;
      const preview = `${finalizedText} ${latestInterimText}`.trim();
      setInterimTranscript(preview);
    };

    recognition.onerror = (event) => {
      const errCode = event?.error || 'unknown';
      if (errCode === 'aborted') {
        cleanupRecognitionState();
        return;
      }

      consecutiveErrorsRef.current += 1;

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        reportError(
          'Microphone permission was denied. Enable mic access in your browser/device settings.',
          { exitHandsFree: true }
        );
      } else if (errCode === 'audio-capture') {
        reportError('No microphone was detected or another app is using it.', {
          exitHandsFree: true,
        });
      } else if (errCode === 'no-speech') {
        if (handsFreeRef.current && consecutiveErrorsRef.current >= 2) {
          reportError('No speech detected. Hands-free mode paused.', {
            exitHandsFree: true,
          });
        } else if (!handsFreeRef.current) {
          reportError('Did not catch any speech. Tap the mic and speak clearly.');
        }
      } else {
        reportError('Voice recognition encountered an error. Please try again.', {
          exitHandsFree: consecutiveErrorsRef.current >= 2,
        });
      }

      cleanupRecognitionState();
    };

    recognition.onend = () => {
      const wasDiscarded = discardTranscriptRef.current;
      const textToSubmit = (finalizedText || latestInterimText).trim();
      cleanupRecognitionState();

      if (wasDiscarded) {
        return;
      }

      if (textToSubmit && !submitted) {
        submitted = true;
        onFinalTranscriptRef.current?.(textToSubmit);
      } else if (
        handsFreeRef.current &&
        consecutiveErrorsRef.current < 2 &&
        !isSpeakingRef.current
      ) {
        handsFreeTimerRef.current = setTimeout(() => {
          if (handsFreeRef.current && !isListeningRef.current && !isSpeakingRef.current) {
            startListening();
          }
        }, 450);
      }
    };

    recognitionRef.current = recognition;
    isListeningRef.current = true;
    setIsListening(true);

    try {
      recognition.start();
      startWaveformMonitor();
    } catch {
      cleanupRecognitionState();
      reportError('Could not start microphone recognition.', {
        exitHandsFree: true,
      });
    }
  }, [
    SpeechRecognitionCtor,
    cleanupRecognitionState,
    clearVoiceError,
    getFreshVoices,
    isIOS,
    isSecure,
    reportError,
    startWaveformMonitor,
    sttSupported,
    ttsSupported,
    unlockMobileTTS,
  ]);

  useEffect(() => {
    if (isListeningRef.current && handsFreeRef.current) {
      stopListening({ discard: true });
      const timer = setTimeout(() => {
        if (handsFreeRef.current && !isSpeakingRef.current) {
          startListening();
        }
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [selectedVoiceURI, startListening, stopListening]);

  const stopSpeaking = useCallback(() => {
    if (speakDelayTimerRef.current) {
      clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    speechQueueRef.current = [];
    streamSentenceBufferRef.current = '';
    streamPendingCompleteRef.current = false;
    isProcessingQueueRef.current = false;
    activeUtteranceRef.current = null;
    isSpeakingRef.current = false;
    setIsSpeaking(false);

    if (ttsSupported && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }, [ttsSupported]);

  const processNextSpeechItem = useCallback(() => {
    if (!ttsSupported) {
      speechQueueRef.current = [];
      isProcessingQueueRef.current = false;
      isSpeakingRef.current = false;
      setIsSpeaking(false);
      return;
    }

    if (speechQueueRef.current.length === 0) {
      if (!streamPendingCompleteRef.current) {
        isProcessingQueueRef.current = false;
        isSpeakingRef.current = false;
        setIsSpeaking(false);

        if (handsFreeRef.current && !isListeningRef.current) {
          handsFreeTimerRef.current = setTimeout(() => {
            if (handsFreeRef.current && !isSpeakingRef.current && !isListeningRef.current) {
              startListening();
            }
          }, 380);
        }
      } else {
        isProcessingQueueRef.current = false;
      }
      return;
    }

    if (isListeningRef.current) {
      stopListening({ discard: true });
    }

    isProcessingQueueRef.current = true;
    isSpeakingRef.current = true;
    setIsSpeaking(true);

    const nextSentence = speechQueueRef.current.shift();
    const persona = getPersonaById(personaIdRef.current);
    const utterance = new SpeechSynthesisUtterance(nextSentence);

    const freshVoices = getFreshVoices();
    const chosenVoice = selectVoiceForPersona(
      freshVoices,
      persona,
      selectedVoiceURIRef.current
    );

    if (chosenVoice) {
      utterance.voice = chosenVoice;
      utterance.lang = chosenVoice.lang;
    }

    const isRemoteGoogleVoice = chosenVoice && !chosenVoice.localService;
    utterance.pitch = isRemoteGoogleVoice ? 1.0 : persona.pitch;
    utterance.rate = isRemoteGoogleVoice ? Math.min(1.05, persona.rate) : persona.rate;

    utterance.onend = () => {
      activeUtteranceRef.current = null;
      processNextSpeechItem();
    };

    utterance.onerror = (event) => {
      activeUtteranceRef.current = null;
      if (event?.error === 'interrupted' || event?.error === 'canceled') {
        return;
      }
      processNextSpeechItem();
    };

    activeUtteranceRef.current = utterance;
    window.speechSynthesis.resume?.();
    window.speechSynthesis.speak(utterance);
  }, [getFreshVoices, startListening, stopListening, ttsSupported]);

  const enqueueSentences = useCallback(
    (sentences) => {
      if (!ttsSupported || !sentences || sentences.length === 0) return;

      if (isListeningRef.current) {
        stopListening({ discard: true });
      }

      speechQueueRef.current.push(...sentences);
      if (!isProcessingQueueRef.current) {
        processNextSpeechItem();
      }
    },
    [processNextSpeechItem, stopListening, ttsSupported]
  );

  const speakText = useCallback(
    (text) => {
      if (!ttsSupported) return;
      unlockMobileTTS();
      const sentences = splitIntoSentences(text);
      if (sentences.length === 0) return;

      const wasActive =
        window.speechSynthesis.speaking || window.speechSynthesis.pending;
      stopSpeaking();

      if (wasActive) {
        speakDelayTimerRef.current = setTimeout(() => {
          enqueueSentences(sentences);
        }, 70);
      } else {
        enqueueSentences(sentences);
      }
    },
    [enqueueSentences, stopSpeaking, ttsSupported, unlockMobileTTS]
  );

  const beginStreamingSpeech = useCallback(() => {
    stopSpeaking();
    streamPendingCompleteRef.current = true;
    streamSentenceBufferRef.current = '';
  }, [stopSpeaking]);

  const feedStreamingToken = useCallback(
    (deltaText) => {
      if (!ttsSupported || !deltaText) return;
      streamSentenceBufferRef.current += deltaText;

      const fenceCount = (streamSentenceBufferRef.current.match(/```/g) || []).length;
      if (fenceCount % 2 === 1) {
        return;
      }

      const boundaryMatch = streamSentenceBufferRef.current.match(
        /^([\s\S]*?[.!?।])(\s+[\s\S]*)$/
      );
      if (boundaryMatch) {
        const completePart = boundaryMatch[1];
        const remainder = boundaryMatch[2];
        streamSentenceBufferRef.current = remainder;

        const sentences = splitIntoSentences(completePart);
        if (sentences.length > 0) {
          enqueueSentences(sentences);
        }
      }
    },
    [enqueueSentences, ttsSupported]
  );

  const finishStreamingSpeech = useCallback(() => {
    streamPendingCompleteRef.current = false;
    const leftover = streamSentenceBufferRef.current.trim();
    streamSentenceBufferRef.current = '';

    if (leftover) {
      const sentences = splitIntoSentences(leftover);
      if (sentences.length > 0) {
        enqueueSentences(sentences);
        return;
      }
    }

    if (!isProcessingQueueRef.current && speechQueueRef.current.length === 0) {
      isSpeakingRef.current = false;
      setIsSpeaking(false);

      if (handsFreeRef.current && !isListeningRef.current) {
        handsFreeTimerRef.current = setTimeout(() => {
          if (handsFreeRef.current && !isSpeakingRef.current && !isListeningRef.current) {
            startListening();
          }
        }, 380);
      }
    }
  }, [enqueueSentences, startListening]);

  const previewPersona = useCallback(
    (targetPersonaId, overrideVoiceURI) => {
      if (!ttsSupported) return;
      const prevPersona = personaIdRef.current;
      const prevURI = selectedVoiceURIRef.current;

      personaIdRef.current = targetPersonaId || prevPersona;
      if (overrideVoiceURI !== undefined) {
        selectedVoiceURIRef.current = overrideVoiceURI;
      }

      const persona = getPersonaById(personaIdRef.current);
      const chosenVoice = selectVoiceForPersona(
        getFreshVoices(),
        persona,
        selectedVoiceURIRef.current
      );

      const lang = (chosenVoice?.lang || '').toLowerCase();
      let sample = `Hi there! I'm ${persona.name}, your ${persona.tagline.toLowerCase()} voice assistant.`;
      if (lang.startsWith('hi')) {
        sample = `नमस्ते! मैं ${persona.name} हूँ, आपकी स्मार्ट एआई असिस्टेंट।`;
      } else if (lang.startsWith('es')) {
        sample = `¡Hola! Soy ${persona.name}, tu asistente de voz inteligente.`;
      } else if (lang.startsWith('fr')) {
        sample = `Bonjour ! Je suis ${persona.name}, votre assistant vocal.`;
      } else if (lang.startsWith('de')) {
        sample = `Hallo! Ich bin ${persona.name}, dein smarter Sprachassistent.`;
      } else if (lang.startsWith('ja')) {
        sample = `こんにちは！スマートアシスタントの${persona.name}です。`;
      } else if (lang.startsWith('ko')) {
        sample = `안녕하세요! 스마트 음성 비서 ${persona.name}입니다.`;
      } else if (lang.startsWith('zh')) {
        sample = `你好！我是你的智能语音助手 ${persona.name}。`;
      }

      speakText(sample);

      personaIdRef.current = prevPersona;
      selectedVoiceURIRef.current = prevURI;
    },
    [getFreshVoices, speakText, ttsSupported]
  );

  const stopAll = useCallback(() => {
    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    handsFreeRef.current = false;
    setHandsFreeState(false);
    stopListening({ discard: true });
    stopSpeaking();
  }, [stopListening, stopSpeaking]);

  const setHandsFree = useCallback(
    (enabled) => {
      if (enabled) {
        if (!sttSupported) {
          reportError(
            isIOS
              ? 'Hands-free mic on iPhone/iPad requires Safari.'
              : 'Hands-free voice loop requires Chrome, Edge, or Safari.'
          );
          return;
        }
        consecutiveErrorsRef.current = 0;
        handsFreeRef.current = true;
        setHandsFreeState(true);
        if (!isListeningRef.current && !isSpeakingRef.current) {
          startListening();
        }
      } else {
        if (handsFreeTimerRef.current) {
          clearTimeout(handsFreeTimerRef.current);
          handsFreeTimerRef.current = null;
        }
        handsFreeRef.current = false;
        setHandsFreeState(false);
        stopListening({ discard: true });
      }
    },
    [isIOS, reportError, startListening, stopListening, sttSupported]
  );

  const toggleHandsFree = useCallback(() => {
    setHandsFree(!handsFreeRef.current);
  }, [setHandsFree]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening({ discard: false });
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  useEffect(() => {
    return () => {
      if (handsFreeTimerRef.current) {
        clearTimeout(handsFreeTimerRef.current);
      }
      if (speakDelayTimerRef.current) {
        clearTimeout(speakDelayTimerRef.current);
      }
      stopAll();
    };
  }, [stopAll]);

  return {
    sttSupported,
    ttsSupported,
    isSecure,
    isIOS,
    isListening,
    isSpeaking,
    handsFree,
    interimTranscript,
    audioLevel,
    waveformBars,
    voiceError,
    availableVoices: voices,
    selectedVoiceLang,
    clearVoiceError,
    startListening,
    stopListening,
    toggleListening,
    speakText,
    beginStreamingSpeech,
    feedStreamingToken,
    finishStreamingSpeech,
    stopSpeaking,
    stopAll,
    setHandsFree,
    toggleHandsFree,
    previewPersona,
  };
}
