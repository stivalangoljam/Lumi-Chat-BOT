import { useCallback, useEffect, useRef, useState } from 'react';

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
    // Replace fenced code blocks with a brief spoken cue
    .replace(/```[\s\S]*?```/g, ' I have shared a code snippet in the chat. ')
    // Remove inline code backticks while keeping content
    .replace(/`([^`]+)`/g, '$1')
    // Convert markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')
    // Remove images ![alt](url)
    .replace(/!\[([^\]]*)\]\((?:[^)]+)\)/g, '$1')
    // Strip headings, blockquotes, list markers
    .replace(/^\s{0,3}(?:#{1,6}|>|\*|-|\d+\.)\s+/gm, '')
    // Strip emphasis / strikethrough markers
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    // Collapse excess whitespace and newlines into natural pauses
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function splitIntoSentences(text = '') {
  const cleaned = stripMarkdownForSpeech(text);
  if (!cleaned) return [];

  const rawSentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Sub-split overly long sentences (> 180 chars) at commas/semicolons for Chrome stability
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

function selectVoiceForPersona(voices, persona) {
  if (!voices || voices.length === 0) return null;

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

  // 1. Match explicit persona name hints
  for (const hint of persona.nameHints) {
    const found = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (found) return found;
  }

  // 2. Match gender hint tokens if present in voice name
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

  // 3. Fallback to local default or distinct index by persona
  const localVoice = pool.find((v) => v.localService) || pool[0];
  return localVoice || voices[0];
}

const BAR_COUNT = 14;
const IDLE_BARS = Array(BAR_COUNT).fill(0.12);

export function useVoiceEngine({
  personaId = 'nova',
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

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [handsFree, setHandsFreeState] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [waveformBars, setWaveformBars] = useState(IDLE_BARS);
  const [voices, setVoices] = useState([]);
  const [voiceError, setVoiceError] = useState('');

  // Refs to prevent stale closures inside Web Speech API event handlers
  const personaIdRef = useRef(personaId);
  const voicesRef = useRef(voices);
  const handsFreeRef = useRef(false);
  const isListeningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const onFinalTranscriptRef = useRef(onFinalTranscript);
  const onVoiceErrorRef = useRef(onVoiceError);

  const recognitionRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafIdRef = useRef(null);

  const speechQueueRef = useRef([]);
  const isProcessingQueueRef = useRef(false);
  const streamSentenceBufferRef = useRef('');
  const streamPendingCompleteRef = useRef(false);
  const consecutiveErrorsRef = useRef(0);
  const handsFreeTimerRef = useRef(null);
  const activeUtteranceRef = useRef(null);

  useEffect(() => {
    personaIdRef.current = personaId;
  }, [personaId]);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onVoiceErrorRef.current = onVoiceError;
  }, [onVoiceError]);

  // Load TTS voices asynchronously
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
    setAudioLevel(0);
    setWaveformBars(IDLE_BARS);
  }, []);

  const startWaveformMonitor = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      // Abort if listening stopped while permission prompt resolved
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
    } catch {
      // Waveform is purely visual; if mic analyser fails, SpeechRecognition may still run
    }
  }, []);

  const stopListening = useCallback(() => {
    isListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      recognitionRef.current = null;
    }

    stopWaveformMonitor();
  }, [stopWaveformMonitor]);

  const startListening = useCallback(async () => {
    if (!sttSupported) {
      reportError(
        'Voice input is unavailable in this browser. Please type your message instead.',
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

    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }

    // Never listen while TTS is active so the assistant does not hear itself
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

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang =
      (typeof navigator !== 'undefined' && navigator.language) || 'en-US';

    let finalizedText = '';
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
      setInterimTranscript(interim || finalizedText);
    };

    recognition.onerror = (event) => {
      const errCode = event?.error || 'unknown';
      if (errCode === 'aborted') {
        return;
      }

      consecutiveErrorsRef.current += 1;

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        reportError(
          'Microphone permission was denied. Enable mic access in your browser settings to use voice.',
          { exitHandsFree: true }
        );
      } else if (errCode === 'audio-capture') {
        reportError('No microphone was detected on this device.', {
          exitHandsFree: true,
        });
      } else if (errCode === 'no-speech') {
        if (handsFreeRef.current && consecutiveErrorsRef.current >= 2) {
          reportError('No speech detected. Hands-free mode paused.', {
            exitHandsFree: true,
          });
        } else if (!handsFreeRef.current) {
          reportError('Did not catch any speech. Tap the mic and try again.');
        }
      } else {
        reportError('Voice recognition encountered an error. Please try again.', {
          exitHandsFree: consecutiveErrorsRef.current >= 2,
        });
      }

      stopListening();
    };

    recognition.onend = () => {
      const textToSubmit = finalizedText.trim();
      stopListening();

      if (textToSubmit && !submitted) {
        submitted = true;
        onFinalTranscriptRef.current?.(textToSubmit);
      } else if (handsFreeRef.current && consecutiveErrorsRef.current < 2 && !isSpeakingRef.current) {
        // Re-arm listening gently if user paused briefly without hitting error cap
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
      stopListening();
      reportError('Could not start microphone recognition.', {
        exitHandsFree: true,
      });
    }
  }, [
    SpeechRecognitionCtor,
    clearVoiceError,
    isSecure,
    reportError,
    startWaveformMonitor,
    stopListening,
    sttSupported,
    ttsSupported,
  ]);

  const stopSpeaking = useCallback(() => {
    speechQueueRef.current = [];
    streamSentenceBufferRef.current = '';
    streamPendingCompleteRef.current = false;
    isProcessingQueueRef.current = false;
    activeUtteranceRef.current = null;
    isSpeakingRef.current = false;
    setIsSpeaking(false);

    if (ttsSupported) {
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

    // Stop mic while speaking so bot cannot hear itself
    if (isListeningRef.current) {
      stopListening();
    }

    isProcessingQueueRef.current = true;
    isSpeakingRef.current = true;
    setIsSpeaking(true);

    const nextSentence = speechQueueRef.current.shift();
    const persona = getPersonaById(personaIdRef.current);
    const utterance = new SpeechSynthesisUtterance(nextSentence);

    const chosenVoice = selectVoiceForPersona(voicesRef.current, persona);
    if (chosenVoice) {
      utterance.voice = chosenVoice;
      utterance.lang = chosenVoice.lang;
    }
    utterance.pitch = persona.pitch;
    utterance.rate = persona.rate;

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
    window.speechSynthesis.speak(utterance);
  }, [startListening, stopListening, ttsSupported]);

  const enqueueSentences = useCallback(
    (sentences) => {
      if (!ttsSupported || !sentences || sentences.length === 0) return;

      if (isListeningRef.current) {
        stopListening();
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
      stopSpeaking();
      const sentences = splitIntoSentences(text);
      if (sentences.length === 0) return;
      enqueueSentences(sentences);
    },
    [enqueueSentences, stopSpeaking, ttsSupported]
  );

  // Feed streaming tokens so TTS starts speaking the first sentence early
  const beginStreamingSpeech = useCallback(() => {
    stopSpeaking();
    streamPendingCompleteRef.current = true;
    streamSentenceBufferRef.current = '';
  }, [stopSpeaking]);

  const feedStreamingToken = useCallback(
    (deltaText) => {
      if (!ttsSupported || !deltaText) return;
      streamSentenceBufferRef.current += deltaText;

      // Avoid breaking inside fenced code blocks while streaming
      const fenceCount = (streamSentenceBufferRef.current.match(/```/g) || []).length;
      if (fenceCount % 2 === 1) {
        return;
      }

      const boundaryMatch = streamSentenceBufferRef.current.match(
        /^([\s\S]*?[.!?])(\s+[\s\S]*)$/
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
    (targetPersonaId) => {
      if (!ttsSupported) return;
      const prevId = personaIdRef.current;
      personaIdRef.current = targetPersonaId;
      const persona = getPersonaById(targetPersonaId);
      speakText(`Hi there! I'm ${persona.name}, your ${persona.tagline.toLowerCase()} voice assistant.`);
      personaIdRef.current = prevId;
    },
    [speakText, ttsSupported]
  );

  const stopAll = useCallback(() => {
    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    handsFreeRef.current = false;
    setHandsFreeState(false);
    stopListening();
    stopSpeaking();
  }, [stopListening, stopSpeaking]);

  const setHandsFree = useCallback(
    (enabled) => {
      if (enabled) {
        if (!sttSupported) {
          reportError(
            'Hands-free voice loop requires Speech Recognition support (try Chrome, Edge, or Safari).'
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
        stopListening();
      }
    },
    [reportError, startListening, stopListening, sttSupported]
  );

  const toggleHandsFree = useCallback(() => {
    setHandsFree(!handsFreeRef.current);
  }, [setHandsFree]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  useEffect(() => {
    return () => {
      if (handsFreeTimerRef.current) {
        clearTimeout(handsFreeTimerRef.current);
      }
      stopAll();
    };
  }, [stopAll]);

  return {
    sttSupported,
    ttsSupported,
    isSecure,
    isListening,
    isSpeaking,
    handsFree,
    interimTranscript,
    audioLevel,
    waveformBars,
    voiceError,
    availableVoices: voices,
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