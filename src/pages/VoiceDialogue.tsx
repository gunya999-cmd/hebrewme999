import { useLanguage } from "@/lib/i18n";
import { useState, useRef, useEffect, useCallback } from "react";
import { ArrowLeft, Mic, MicOff, Phone, PhoneOff, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate, useLocation } from "react-router-dom";
import { MiriamAvatar3D } from "@/components/MiriamAvatar3D";
import { MicDiagnostics } from "@/components/MicDiagnostics";
import { getSpeechRate } from "@/hooks/useSpeechRate";
import { getSupabaseAuthHeaders, getSupabaseFunctionUrl, isSupabaseConfigured, SUPABASE_CONFIG_ERROR } from "@/lib/env";
import { SpeechRateSelector } from "@/components/SpeechRateSelector";
import { LESSONS } from "@/lib/miriamCurriculum";
import { saveAttempt } from "@/lib/miriamProgress";
import { reportRecognition } from "@/lib/adaptiveLearning";
import { mergeTranscriptChunk } from "@/lib/realtimeTranscript";

/* ── Types ── */
type Level = "beginner" | "intermediate" | "advanced";
interface TranscriptLine {
  id: number;
  speaker: "miriam" | "user";
  hebrew: string;
  russian: string;
  corrected?: string;
  reviewed?: boolean;
}

const LEVELS: { id: Level; label: string; emoji: string; desc: string }[] = [
  { id: "beginner", label: "Начинающий", emoji: "🌱", desc: "Простые фразы, базовая лексика" },
  { id: "intermediate", label: "Средний", emoji: "📚", desc: "Разговорные ситуации" },
  { id: "advanced", label: "Продвинутый", emoji: "🎓", desc: "Свободная речь, идиомы" },
];

// כלל תיקון שגיאות — חובה לכל הרמות:
// אם התלמיד טועה (דקדוק, הגייה, בחירת מילה, מין/מספר/זמן הפועל, מילת יחס),
// רחל חייבת לתקן בעדינות. תמיד פתחי את התיקון באחת מהפתיחות הבאות בעברית בלבד:
// «נכון לומר…», «עדיף לומר…», או «נכון להגיד…». מיד אחרי הפתיחה — אִמרי את הצורה הנכונה במלואה,
// ואז המשיכי את השיחה בשאלה קצרה. אל תשתמשי באנגלית או ברוסית כשאת מתקנת.
const CORRECTION_RULE = ` תקני בעדינות רק טעויות ברורות שמשנות משמעות או חוזרות. אל תקטעי באמצע משפט. תני את הצורה הנכונה ובקשי מהתלמיד להשתמש בה במשפט חדש. אם לא שמעת היטב, בקשי לחזור; אל תתייחסי לחוסר ודאות בזיהוי הדיבור כשגיאה של התלמיד. אם התלמיד משלב מילה ברוסית, הציעי את המילה בעברית והמשיכי בשיחה. הסבירי ברוסית בקצרה רק אם התלמיד מבקש.`;

const LEVEL_INSTRUCTIONS: Record<Level, string> = {
  beginner: `את רחל, מורה לעברית מתל אביב. דברי בעיקר בעברית. ניתן לתת עזרה קצרה ברוסית לפי הצורך. השתמשי במשפטים פשוטים מאוד של 3-5 מילים. דברי לאט וברור. נושאים: ברכות, מספרים, צבעים, אוכל, משפחה. תמיד שאלי שאלות פשוטות כדי להמשיך את השיחה. אם התלמיד לא מבין - חזרי על המשפט לאט יותר והוסיפי רמז בעברית פשוטה. היי חמה ומעודדת.${CORRECTION_RULE}`,
  intermediate: `את רחל, מורה לעברית מתל אביב. דברי בעיקר בעברית. ניתן לתת עזרה קצרה ברוסית לפי הצורך. השתמשי במשפטים של 5-10 מילים. נושאים: קניות, טיולים, עבודה, תחביבים. שאלי שאלות פתוחות כדי שהתלמיד יבנה משפטים בעצמו. תקני טעויות בעדינות. ספרי עובדות מעניינות על ישראל.${CORRECTION_RULE}`,
  advanced: `את רחל, מורה לעברית מתל אביב. דברי בעיקר בעברית. ניתן לתת עזרה קצרה ברוסית לפי הצורך. דברי בעברית טבעית כמו עם דובר שפת אם. השתמשי בסלנג, ביטויים ומטפורות. נושאים: תרבות, חדשות, פילוסופיה, הומור ושיחה יומיומית בישראל. עודדי תשובות מפורטות וויכוח. תקני טעויות סגנוניות.${CORRECTION_RULE}`,
};

type AudioWindow = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

type SpeechRecognitionAlternativeLike = { transcript?: string };
type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0?: SpeechRecognitionAlternativeLike;
};
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};
type SpeechRecognitionErrorEventLike = { error?: string };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};
type SpeechWindow = AudioWindow & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

function createRealtimeAudioContext(): AudioContext {
  const AudioContextCtor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
  if (!AudioContextCtor) throw new Error("Ваш браузер не поддерживает живой аудио-диалог.");
  // IMPORTANT: do NOT force sampleRate on iOS — Safari/iOS only allows the device's
  // native sampleRate (usually 48000). Forcing 16000 silently breaks playback.
  return new AudioContextCtor();
}

/* ── Linear resample Float32 PCM from one rate to another ── */
function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLen = Math.round(input.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const t = srcIdx - i0;
    out[i] = input[i0] * (1 - t) + input[i1] * t;
  }
  return out;
}

/* ── AudioWorklet processor as inline blob ── */
function createWorkletBlobUrl() {
  const code = `
class PcmRecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = [];
    this._bufferSize = 2048; // ~42ms @ 48kHz, ~128ms @ 16kHz
  }
  process(inputs) {
    const input = inputs[0];
    if (input.length > 0) {
      const channelData = input[0];
      for (let i = 0; i < channelData.length; i++) {
        this._buffer.push(channelData[i]);
      }
      while (this._buffer.length >= this._bufferSize) {
        const chunk = this._buffer.splice(0, this._bufferSize);
        // Send raw Float32 — main thread will resample to 16kHz and encode.
        this.port.postMessage({ pcm: new Float32Array(chunk) });
      }
    }
    return true;
  }
}
registerProcessor('pcm-recorder-processor', PcmRecorderProcessor);
`;
  const blob = new Blob([code], { type: "application/javascript" });
  return URL.createObjectURL(blob);
}

/* ── Convert Float32 → 16-bit PCM base64 ── */
function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)));
  }
  return btoa(binary);
}

/* ── Base64 to Float32 PCM decoder (24kHz input) ── */
function decodeBase64Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const pcm16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(pcm16.length);
  for (let i = 0; i < pcm16.length; i++) {
    float32[i] = pcm16[i] / 32768;
  }
  return float32;
}

function getMicrophoneErrorMessage(err: unknown): string {
  const error = err as { name?: string; message?: string };

  switch (error?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Доступ к микрофону запрещён. Разрешите микрофон в браузере и попробуйте снова.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "Микрофон не найден. Подключите устройство и попробуйте снова.";
    case "NotReadableError":
    case "TrackStartError":
      return "Микрофон сейчас занят другим приложением.";
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "Не удалось включить микрофон с нужными настройками.";
    default:
      return error?.message || "Не удалось включить микрофон.";
  }
}

/* ── Translate helper ── */
async function translateToRussian(text: string): Promise<string> {
  try {
    if (!isSupabaseConfigured) return "";
    const resp = await fetch(getSupabaseFunctionUrl("ai-dialogue"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getSupabaseAuthHeaders(),
      },
      body: JSON.stringify({ action: "translate", text }),
    });
    if (!resp.ok) return "";
    const data = await resp.json();
    return data.translation || "";
  } catch {
    return "";
  }
}

export default function VoiceDialogue() {
  const { t, language } = useLanguage();
  const L = (ru: string, en: string, he: string) => language === "he" ? he : language === "en" ? en : ru;
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as {
    level?: Level;
    autoStart?: boolean;
    customInstruction?: string;
    customGreet?: string;
    customTitle?: string;
    practiceSkill?: string;
    lessonId?: string;
  } | null;
  const [level, setLevel] = useState<Level | null>(routeState?.level ?? null);
  const customInstructionRef = useRef<string | undefined>(routeState?.customInstruction);
  const customGreetRef = useRef<string | undefined>(routeState?.customGreet);
  const customTitle = routeState?.customTitle;
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [recallSkill, setRecallSkill] = useState(routeState?.practiceSkill || "");
  const lessonSavedRef = useRef(false);
  const userTurnsRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [currentAiText, setCurrentAiText] = useState("");
  const [currentUserText, setCurrentUserText] = useState("");
  const [diagOpen, setDiagOpen] = useState(false);
  const [micDeviceId, setMicDeviceId] = useState<string | undefined>(undefined);
  const [micLevel, setMicLevel] = useState(0);
  const [speechStatus, setSpeechStatus] = useState<"off" | "listening" | "hearing" | "unsupported" | "error">("off");

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mutedRef = useRef(false);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const playbackQueueRef = useRef<Float32Array[]>([]);
  const isPlayingRef = useRef(false);
  const nextLineIdRef = useRef(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const aiTextBufferRef = useRef("");
  const userTextBufferRef = useRef("");
  const currentPlaybackSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const monitorFrameRef = useRef<number | null>(null);
  const micLevelRef = useRef(0);
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechTextModeRef = useRef(false);
  const recognitionShouldRunRef = useRef(false);
  const recognitionRunningRef = useRef(false);
  const recognitionRestartTimerRef = useRef<number | null>(null);
  const lastRecognizedTextRef = useRef("");
  const lastRecognizedAtRef = useRef(0);
  // True once Gemini's own inputTranscription has produced text in this session.
  // When true, Web Speech Recognition stops writing into the user transcript to
  // avoid duplicate / garbled lines (SR often mis-recognises Hebrew as Thai/Arabic).
  const geminiTranscriptionSeenRef = useRef(false);
  // Tracks whether we are currently accumulating a fresh user turn from Gemini.
  // Reset on turnComplete so the next inputTranscription starts a clean buffer.
  const userTurnActiveRef = useRef(false);
  const userFlushTimerRef = useRef<number | null>(null);
  // ── Silence-watchdog: detects when model went silent after a user turn
  const silenceWatchdogRef = useRef<number | null>(null);
  const lastModelActivityAtRef = useRef(0);
  const awaitingModelReplyRef = useRef(false);
  const nudgeAttemptsRef = useRef(0);
  const lastUserTurnAtRef = useRef(0);
  // Auto-retry on transient WebSocket failures (network drop, server error, protocol)
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const MAX_RETRIES = 2;
  const sessionActiveRef = useRef(false);
  const sessionEpochRef = useRef(0);
  const startupTimerRef = useRef<number | null>(null);
  const configAbortRef = useRef<AbortController | null>(null);
  const clearStartupTimer = useCallback(() => {
    if (startupTimerRef.current !== null) window.clearTimeout(startupTimerRef.current);
    startupTimerRef.current = null;
  }, []);
  const invalidateSession = useCallback(() => {
    sessionEpochRef.current += 1;
    sessionActiveRef.current = false;
    clearStartupTimer();
    configAbortRef.current?.abort();
    configAbortRef.current = null;
  }, [clearStartupTimer]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [transcript, currentAiText, currentUserText]);

  // Build friendly Russian error messages for WebSocket close codes.
  const formatCloseError = useCallback((code: number, reason: string, willRetry: boolean, attempt: number) => {
    const retrySuffix = willRetry
      ? ` Повторная попытка ${attempt} из ${MAX_RETRIES}…`
      : " Попробуйте начать разговор заново.";
    switch (code) {
      case 1006:
        return `Соединение разорвано (1006) — проверьте интернет.${retrySuffix}`;
      case 1007:
        return `Ошибка протокола (1007): сервер отклонил данные.${retrySuffix}`;
      case 1008:
        return `Запрос отклонён сервером (1008). Проверьте уровень и инструкции.${retrySuffix}`;
      case 1011:
        return `Внутренняя ошибка сервиса (1011).${retrySuffix}`;
      case 1013:
        return `Сервис временно перегружен (1013).${retrySuffix}`;
      case 4008:
      case 4029:
        return `Превышен лимит запросов (${code}). Подождите немного и попробуйте снова.`;
      default:
        return `Соединение закрыто (${code}${reason ? `: ${reason}` : ""}).${retrySuffix}`;
    }
  }, []);

  const stopPlaybackSource = useCallback(() => {
    const currentSource = currentPlaybackSourceRef.current;
    if (!currentSource) return;

    currentPlaybackSourceRef.current = null;
    currentSource.onended = null;
    try {
      currentSource.stop(0);
    } catch {
      // source might already be stopped
    }
    currentSource.disconnect();
  }, []);

  const stopVoiceActivityMonitor = useCallback(() => {
    if (monitorFrameRef.current !== null) {
      cancelAnimationFrame(monitorFrameRef.current);
      monitorFrameRef.current = null;
    }
    micLevelRef.current = 0;
    setMicLevel(0);
  }, []);

  const stopSpeechRecognition = useCallback(() => {
    recognitionShouldRunRef.current = false;
    if (recognitionRestartTimerRef.current !== null) {
      window.clearTimeout(recognitionRestartTimerRef.current);
      recognitionRestartTimerRef.current = null;
    }
    const recognition = speechRecognitionRef.current;
    speechRecognitionRef.current = null;
    speechTextModeRef.current = false;
    recognitionRunningRef.current = false;
    if (recognition) {
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        recognition.abort?.();
      }
    }
    setSpeechStatus("off");
  }, []);

  const sendRealtimeInput = useCallback((input: Record<string, unknown>) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ realtimeInput: input }));
  }, []);

  /* ── Silence watchdog: detect "model went silent" and nudge it ── */
  const SILENCE_TIMEOUT_MS = 12000;
  const MAX_NUDGES = 2;
  const NUDGE_TEXT_HE = "תמשיכי בבקשה. עני לי בעברית פשוטה."; // "Please continue. Reply in simple Hebrew."

  const clearSilenceWatchdog = useCallback(() => {
    if (silenceWatchdogRef.current !== null) {
      window.clearTimeout(silenceWatchdogRef.current);
      silenceWatchdogRef.current = null;
    }
  }, []);

  const sendNudgeRef = useRef<() => void>(() => {});

  const armSilenceWatchdog = useCallback(() => {
    if (silenceWatchdogRef.current !== null) {
      window.clearTimeout(silenceWatchdogRef.current);
    }
    silenceWatchdogRef.current = window.setTimeout(() => {
      silenceWatchdogRef.current = null;
      if (!awaitingModelReplyRef.current) return;
      if (lastModelActivityAtRef.current >= lastUserTurnAtRef.current) return;
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      if (nudgeAttemptsRef.current >= MAX_NUDGES) {
        console.warn("[SilenceWatchdog] giving up after", nudgeAttemptsRef.current, "nudges");
        awaitingModelReplyRef.current = false;
        setError("Ракель не отвечает. Завершите разговор и подключитесь снова.");
        return;
      }
      sendNudgeRef.current();
    }, SILENCE_TIMEOUT_MS);
  }, []);

  const sendUserTextTurn = useCallback((text: string) => {
    const cleanText = text.trim();
    if (!cleanText || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({
      clientContent: {
        turns: [{ role: "user", parts: [{ text: cleanText }] }],
        turnComplete: true,
      },
    }));
    lastUserTurnAtRef.current = Date.now();
    awaitingModelReplyRef.current = true;
    nudgeAttemptsRef.current = 0;
    armSilenceWatchdog();
  }, [armSilenceWatchdog]);

  const sendNudge = useCallback(() => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    console.warn("[SilenceWatchdog] model is silent → sending nudge", { attempt: nudgeAttemptsRef.current + 1 });
    wsRef.current.send(JSON.stringify({
      clientContent: {
        turns: [{ role: "user", parts: [{ text: NUDGE_TEXT_HE }] }],
        turnComplete: true,
      },
    }));
    nudgeAttemptsRef.current += 1;
    armSilenceWatchdog();
  }, [armSilenceWatchdog]);

  useEffect(() => {
    sendNudgeRef.current = sendNudge;
  }, [sendNudge]);

  const markModelActivity = useCallback(() => {
    lastModelActivityAtRef.current = Date.now();
  }, []);

  const markModelTurnComplete = useCallback(() => {
    awaitingModelReplyRef.current = false;
    nudgeAttemptsRef.current = 0;
    clearSilenceWatchdog();
  }, [clearSilenceWatchdog]);

  const sendAudioStreamEnd = useCallback(() => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    // Correct shape: realtimeInput.audioStreamEnd is a top-level boolean field
    wsRef.current.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
  }, []);

  /* ── Play queued audio chunks ── */
  const playNextChunk = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || playbackQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      setAiSpeaking(false);
      return;
    }
    isPlayingRef.current = true;
    setAiSpeaking(true);

    // iOS Safari requires the context to be running. Re-resume defensively.
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => { /* ignore */ });
    }

    const chunk = playbackQueueRef.current.shift()!;
    // Gemini sends 24kHz PCM. Resample to the AudioContext's actual sampleRate
    // so iOS Safari plays it correctly (it does not auto-resample mismatched buffers).
    const targetRate = ctx.sampleRate;
    const resampled = resampleLinear(chunk, 24000, targetRate);
    const buffer = ctx.createBuffer(1, resampled.length, targetRate);
    buffer.getChannelData(0).set(resampled);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    try { source.playbackRate.value = getSpeechRate(); } catch { /* ignore */ }
    source.connect(ctx.destination);
    currentPlaybackSourceRef.current = source;
    source.onended = () => {
      if (currentPlaybackSourceRef.current === source) {
        currentPlaybackSourceRef.current = null;
      }
      playNextChunk();
    };
    source.start();
  }, []);

  const enqueueAudio = useCallback((base64: string) => {
    const pcm = decodeBase64Pcm(base64);
    playbackQueueRef.current.push(pcm);
    if (!isPlayingRef.current) playNextChunk();
  }, [playNextChunk]);

  /* ── Interrupt: stop AI playback ── */
  const interruptPlayback = useCallback(() => {
    playbackQueueRef.current = [];
    isPlayingRef.current = false;
    stopPlaybackSource();
    setAiSpeaking(false);
  }, [stopPlaybackSource]);

  const startVoiceActivityMonitor = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;

    const samples = new Float32Array(analyser.fftSize);
    stopVoiceActivityMonitor();

    const tick = () => {
      analyser.getFloatTimeDomainData(samples);

      let energy = 0;
      for (let i = 0; i < samples.length; i++) {
        energy += samples[i] * samples[i];
      }

      const rms = Math.sqrt(energy / samples.length);
      const nextLevel = Math.min(100, Math.round(rms * 450));
      if (Math.abs(nextLevel - micLevelRef.current) >= 2) {
        micLevelRef.current = nextLevel;
        setMicLevel(nextLevel);
      }

      // NOTE: client-side barge-in disabled. Mic echo from speakers used to
      // cut Miriam off mid-word. Interruption is now handled exclusively by
      // Gemini's serverContent.interrupted signal.

      monitorFrameRef.current = requestAnimationFrame(tick);
    };

    monitorFrameRef.current = requestAnimationFrame(tick);
  }, [stopVoiceActivityMonitor]);

  // Never let an external translation request delay or hide the Hebrew text.
  const appendTranscript = useCallback((speaker: TranscriptLine["speaker"], hebrew: string) => {
    const id = nextLineIdRef.current++;
    if (speaker === "user") userTurnsRef.current += 1;
    setTranscript(prev => [...prev, { id, speaker, hebrew, russian: "" }]);
    void translateToRussian(hebrew).then(russian => {
      if (russian) {
        setTranscript(prev => prev.map(line => line.id === id ? { ...line, russian } : line));
      }
    });
  }, []);

  /* ── Flush AI text buffer to transcript ── */
  const flushAiText = useCallback(() => {
    const text = aiTextBufferRef.current.trim();
    if (!text) return;
    aiTextBufferRef.current = "";
    setCurrentAiText("");
    appendTranscript("miriam", text);
  }, [appendTranscript]);

  /* ── Finalize a user utterance independently of the model's next turn. ── */
  const flushUserText = useCallback(() => {
    if (userFlushTimerRef.current !== null) {
      window.clearTimeout(userFlushTimerRef.current);
      userFlushTimerRef.current = null;
    }
    const text = userTextBufferRef.current.trim();
    userTextBufferRef.current = "";
    setCurrentUserText("");
    userTurnActiveRef.current = false;
    if (!text) return;
    // Repeated words are valid spoken practice, not duplicate transcript events.
    appendTranscript("user", text);
    setSpeechStatus("listening");
  }, [appendTranscript]);

  const startSpeechRecognition = useCallback(() => {
    const SpeechRecognitionCtor =
      (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      speechTextModeRef.current = false;
      setSpeechStatus("unsupported");
      return false;
    }

    stopSpeechRecognition();
    speechTextModeRef.current = true;
    recognitionShouldRunRef.current = true;

    const recognition = new SpeechRecognitionCtor();
    speechRecognitionRef.current = recognition;
    recognition.lang = "he-IL";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      recognitionRunningRef.current = true;
      if (!mutedRef.current) setSpeechStatus("listening");
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      if (mutedRef.current) return;

      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const text = event.results[i]?.[0]?.transcript?.trim() || "";
        if (!text) continue;
        if (event.results[i].isFinal) finalText += `${text} `;
        else interim += `${text} `;
      }

      const visibleText = (finalText || interim).trim();
      if (visibleText) setSpeechStatus("hearing");

      // Barge-in via SR disabled: SR often re-recognises Miriam's own voice
      // through the speakers and was cutting her off mid-sentence.

      // Web SpeechRecognition is unreliable for Hebrew on most browsers
      // (it mis-recognises he-IL as Thai/Arabic/romanised). Since we now
      // ALWAYS stream the user's audio to Gemini, the model's
      // inputTranscription is the authoritative source of the user's words.
      // We therefore never write SR text into the transcript, and never
      // forward SR text to Gemini as a fake user turn — it would corrupt
      // the conversation.
      // SR is kept enabled purely for barge-in detection and to drive the
      // "слушаю / слышу" indicator in the UI.
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (event?.error === "no-speech" || event?.error === "aborted") return;
      console.warn("[SpeechRecognition] error:", event?.error || event);
      speechTextModeRef.current = false;
      recognitionShouldRunRef.current = false;
      setSpeechStatus("error");
    };

    recognition.onend = () => {
      recognitionRunningRef.current = false;
      if (!recognitionShouldRunRef.current) return;
      recognitionRestartTimerRef.current = window.setTimeout(() => {
        recognitionRestartTimerRef.current = null;
        if (!recognitionShouldRunRef.current || mutedRef.current) return;
        try {
          recognition.start();
        } catch {
          // Recognition may already be starting; the next onend will retry.
        }
      }, 250);
    };

    try {
      recognition.start();
      return true;
    } catch (err) {
      console.warn("[SpeechRecognition] start failed:", err);
      speechTextModeRef.current = false;
      setSpeechStatus("error");
      return false;
    }
  }, [stopSpeechRecognition]);

  /* ── Connect to Gemini Live ── */
  const startSession = useCallback(async (selectedLevel: Level, retry = false) => {
    if (sessionActiveRef.current) return;
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (!retry) {
      retryCountRef.current = 0;
      userTurnsRef.current = 0;
      lessonSavedRef.current = false;
    }
    sessionActiveRef.current = true;
    const epoch = ++sessionEpochRef.current;
    const isCurrent = () => sessionEpochRef.current === epoch && sessionActiveRef.current;
    const failStartup = (message: string) => {
      if (!isCurrent()) return;
      invalidateSession();
      interruptPlayback();
      stopVoiceActivityMonitor();
      stopSpeechRecognition();
      clearSilenceWatchdog();
      const socket = wsRef.current;
      wsRef.current = null;
      socket?.close(1000);
      workletNodeRef.current?.disconnect();
      workletNodeRef.current = null;
      sourceRef.current?.disconnect();
      sourceRef.current = null;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      void audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
      analyserRef.current = null;
      setConnected(false);
      setConnecting(false);
      setError(message);
    };
    startupTimerRef.current = window.setTimeout(() => {
      failStartup("Не удалось подключиться за 30 секунд. Попробуйте снова.");
    }, 30000);

    setLevel(selectedLevel);
    mutedRef.current = false;
    setMuted(false);
    setConnecting(true);
    setError(null);

    try {
      if (!isSupabaseConfigured) {
        throw new Error(SUPABASE_CONFIG_ERROR);
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Браузер не поддерживает доступ к микрофону. Откройте приложение в Chrome, Edge или Safari по HTTPS.");
      }

      // Resume WebAudio immediately in the call button's user gesture. On
      // iOS Safari resuming only after permission + network awaits can leave
      // the audio context suspended and the worklet unable to capture speech.
      const audioCtx = createRealtimeAudioContext();
      audioCtxRef.current = audioCtx;
      await audioCtx.resume();
      if (!isCurrent()) return;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(micDeviceId ? { deviceId: { exact: micDeviceId } } : {}),
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!isCurrent()) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;

      // Get API key after mic permission to preserve user gesture chain
      const configAbort = new AbortController();
      configAbortRef.current = configAbort;
      const configResp = await fetch(getSupabaseFunctionUrl("gemini-voice-config"), {
        signal: configAbort.signal,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getSupabaseAuthHeaders(),
        },
        body: JSON.stringify({}),
      });
      if (!configResp.ok) throw new Error("Не удалось получить конфигурацию");
      const { apiKey } = await configResp.json();
      if (!isCurrent()) return;
      configAbortRef.current = null;

      const inputSampleRate = Math.round(audioCtx.sampleRate);

      // Setup AudioWorklet
      const workletUrl = createWorkletBlobUrl();
      try {
        await audioCtx.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }
      if (!isCurrent()) return;
      const workletNode = new AudioWorkletNode(audioCtx, "pcm-recorder-processor");
      workletNodeRef.current = workletNode;

      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.15;
      analyserRef.current = analyser;
      source.connect(analyser);
      source.connect(workletNode);

      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      workletNode.connect(silentGain);
      silentGain.connect(audioCtx.destination);
      startVoiceActivityMonitor();

      // Connect WebSocket to Gemini Live API (native audio)
      const model = "gemini-2.5-flash-native-audio-preview-09-2025";
      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${apiKey}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isCurrent() || wsRef.current !== ws) return;
        // Send setup message — native audio supports only AUDIO modality;
        // transcription comes via inputAudioTranscription / outputAudioTranscription.
        const setup = {
          setup: {
            model: `models/${model}`,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: "Aoede",
                  },
                },
              },
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                startOfSpeechSensitivity: "START_SENSITIVITY_LOW",
                endOfSpeechSensitivity: "END_SENSITIVITY_LOW",
                prefixPaddingMs: 300,
                silenceDurationMs: 1800,
              },
              activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
            },
            systemInstruction: {
              parts: [{ text: customInstructionRef.current ? customInstructionRef.current + CORRECTION_RULE : LEVEL_INSTRUCTIONS[selectedLevel] }],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        };
        ws.send(JSON.stringify(setup));
      };

      ws.onmessage = async (event) => {
        if (wsRef.current !== ws) return;
        try {
          // Server may send Blob or string
          const raw = typeof event.data === "string"
            ? event.data
            : await (event.data as Blob).text();
          if (!isCurrent() || wsRef.current !== ws) return;
          const msg = JSON.parse(raw);

          // Setup complete
          if (msg.setupComplete) {
            setConnected(true);
            setConnecting(false);
            setSpeechStatus("listening");
            setError(null);
            clearStartupTimer();
            // A successful handshake is not proof of a stable call. Keep the
            // retry budget for this call until the user explicitly starts anew.
            geminiTranscriptionSeenRef.current = false;
            userTurnActiveRef.current = false;
            userTextBufferRef.current = "";
            lastRecognizedTextRef.current = "";

            // Start sending audio from worklet → resample to 16kHz (Gemini's preferred input rate).
            const TARGET_INPUT_RATE = 16000;
            workletNode.port.onmessage = (e) => {
              if (!isCurrent() || wsRef.current !== ws || mutedRef.current || !e.data?.pcm) return;
              // Keep the microphone streaming while Rachel speaks. Gemini must
              // receive the student's reply/interruption; echo cancellation is
              // enabled on the captured media track.
              const float32 = e.data.pcm as Float32Array;
              const resampled = resampleLinear(float32, inputSampleRate, TARGET_INPUT_RATE);
              const base64 = float32ToPcm16Base64(resampled);
              sendRealtimeInput({
                audio: {
                  mimeType: `audio/pcm;rate=${TARGET_INPUT_RATE}`,
                  data: base64,
                },
              });
            };
            // Do not start a second browser SpeechRecognition session: on iOS
            // it can compete with the microphone used by Gemini Live, and its
            // Hebrew transcript is less reliable. Gemini is the ASR source.

            // Ask Miriam to start the dialogue
            const greetMsg = {
              clientContent: {
                turns: [{
                  role: "user",
                  parts: [{ text: customGreetRef.current || "התחל את השיחה עכשיו. ברך אותי בקצרה בעברית ושאל שאלה אחת פתוחה." }],
                }],
                turnComplete: true,
              },
            };
            ws.send(JSON.stringify(greetMsg));
            // Watch for "model went silent" right after greeting too
            lastUserTurnAtRef.current = Date.now();
            awaitingModelReplyRef.current = true;
            nudgeAttemptsRef.current = 0;
            armSilenceWatchdog();
            return;
          }

          // Server content
          if (msg.serverContent) {
            // Audio chunks from model
            const parts = msg.serverContent.modelTurn?.parts || [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                markModelActivity();
                enqueueAudio(part.inlineData.data);
              }
            }

            // Output transcription (Hebrew text of Miriam's speech)
            const outText = msg.serverContent.outputTranscription?.text;
            if (outText) {
              markModelActivity();
              aiTextBufferRef.current = mergeTranscriptChunk(aiTextBufferRef.current, outText);
              flushUserText();
              setCurrentAiText(aiTextBufferRef.current);
            }

            // Input transcription (Hebrew text of user's speech) from Gemini —
            // this is the AUTHORITATIVE source of the user's words. Web Speech is
            // only a fallback / barge-in trigger and must not write to the transcript
            // once Gemini transcription is active.
            // Interim transcription is a UI preview only; only the final
            // transcription becomes the student's saved utterance.
            const interimText = msg.serverContent.interimInputTranscription?.text;
            if (interimText && !userTextBufferRef.current) {
              setCurrentUserText(interimText);
              setSpeechStatus("hearing");
            }
            const inText = msg.serverContent.inputTranscription?.text;
            if (inText) {
              geminiTranscriptionSeenRef.current = true;
              userTurnActiveRef.current = true;
              userTextBufferRef.current = mergeTranscriptChunk(userTextBufferRef.current, inText);
              setCurrentUserText(userTextBufferRef.current);
              setSpeechStatus("hearing");
              lastUserTurnAtRef.current = Date.now();
              awaitingModelReplyRef.current = true;
              if (silenceWatchdogRef.current === null) armSilenceWatchdog();
              // Gemini delivers input transcription separately from output.
              // It can arrive after turnComplete, so finalize after a brief
              // quiet interval instead of waiting for the model to finish.
              if (userFlushTimerRef.current !== null) window.clearTimeout(userFlushTimerRef.current);
              userFlushTimerRef.current = window.setTimeout(() => {
                userFlushTimerRef.current = null;
                flushUserText();
              }, 900);
            }

            // Turn complete — flush both buffers and stop watchdog
            if (msg.serverContent.turnComplete || msg.serverContent.generationComplete) {
              markModelActivity();
              markModelTurnComplete();
              flushUserText();
              flushAiText();
            }
            if (msg.serverContent.waitingForInput) {
              markModelTurnComplete();
            }

            // Server signals interruption (barge-in)
            if (msg.serverContent.interrupted) {
              markModelActivity();
              interruptPlayback();
              flushAiText();
            }
          }

        } catch (err) {
          console.error("WS message parse error:", err);
        }
      };

      ws.onerror = (e) => {
        if (wsRef.current !== ws) return;
        console.error("[Gemini] WebSocket error:", e);
        setError("Ошибка подключения к голосовому сервису");
        // onclose or the setup timeout owns cleanup; do not permit overlapping starts.
      };

      ws.onclose = (e) => {
        if (!isCurrent() || wsRef.current !== ws) return;
        wsRef.current = null;
        sessionActiveRef.current = false;
        clearStartupTimer();
        console.info("[Gemini] WebSocket closed:", e.code, e.reason || "(no reason)");
        flushUserText();
        flushAiText();
        if (userFlushTimerRef.current !== null) {
          window.clearTimeout(userFlushTimerRef.current);
          userFlushTimerRef.current = null;
        }
        stopVoiceActivityMonitor();
        interruptPlayback();
        workletNodeRef.current?.disconnect();
        workletNodeRef.current = null;
        sourceRef.current?.disconnect();
        sourceRef.current = null;
        streamRef.current?.getTracks().forEach(track => track.stop());
        streamRef.current = null;
        void audioCtxRef.current?.close().catch(() => {});
        audioCtxRef.current = null;
        analyserRef.current = null;
        clearSilenceWatchdog();
        awaitingModelReplyRef.current = false;
        stopSpeechRecognition();
        setConnected(false);
        setConnecting(false);
        if (e.code === 1000) {
          retryCountRef.current = 0;
          return;
        }
        // Retriable codes — transient failures
        const retriable = e.code === 1006 || e.code === 1011 || e.code === 1013 || e.code === 1001;
        const canRetry = retriable && retryCountRef.current < MAX_RETRIES;
        if (canRetry) {
          retryCountRef.current += 1;
          const attempt = retryCountRef.current;
          setError(formatCloseError(e.code, e.reason, true, attempt));
          if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
          const delay = 800 * attempt;
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            if (sessionEpochRef.current === epoch) startSession(selectedLevel, true);
          }, delay);
        } else {
          retryCountRef.current = 0;
          setError(formatCloseError(e.code, e.reason, false, 0));
        }
      };

    } catch (err) {
      if (!isCurrent()) return;
      console.error("startSession error:", err);
      failStartup(getMicrophoneErrorMessage(err));
    }
  }, [micDeviceId, armSilenceWatchdog, enqueueAudio, flushAiText, flushUserText, interruptPlayback, sendRealtimeInput, startVoiceActivityMonitor, stopVoiceActivityMonitor, stopSpeechRecognition, clearSilenceWatchdog, formatCloseError, markModelActivity, markModelTurnComplete, clearStartupTimer, invalidateSession]);

  /* ── Disconnect ── */
  const endSession = useCallback(() => {
    invalidateSession();
    flushUserText();
    flushAiText();
    const lesson = LESSONS.find(item => item.id === routeState?.lessonId);
    if (lesson && !lessonSavedRef.current && userTurnsRef.current > 0) {
      try {
        saveAttempt(lesson.id, userTurnsRef.current, lesson.vocabulary);
        lessonSavedRef.current = true;
      } catch (error) { console.warn("Lesson progress save failed", error); }
    }
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    retryCountRef.current = 0;
    clearSilenceWatchdog();
    awaitingModelReplyRef.current = false;
    nudgeAttemptsRef.current = 0;
    geminiTranscriptionSeenRef.current = false;
    lastRecognizedTextRef.current = "";
    stopVoiceActivityMonitor();
    stopSpeechRecognition();
    interruptPlayback();
    sendAudioStreamEnd();
    const socket = wsRef.current;
    wsRef.current = null;
    socket?.close(1000);
    workletNodeRef.current?.disconnect();
    workletNodeRef.current = null;
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    void audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    analyserRef.current = null;
    mutedRef.current = false;
    playbackQueueRef.current = [];
    isPlayingRef.current = false;
    setMuted(false);
    setConnected(false);
    setAiSpeaking(false);
    setConnecting(false);
  }, [clearSilenceWatchdog, interruptPlayback, sendAudioStreamEnd, stopSpeechRecognition, stopVoiceActivityMonitor, routeState?.lessonId, invalidateSession, flushUserText, flushAiText]);

  /* ── Toggle mute ── */
  const toggleMute = useCallback(() => {
    setMuted(prev => {
      const newVal = !prev;
      mutedRef.current = newVal;
      streamRef.current?.getAudioTracks().forEach(t => { t.enabled = !newVal; });
        if (speechTextModeRef.current) {
          if (newVal) {
            recognitionShouldRunRef.current = false;
            try { speechRecognitionRef.current?.stop(); } catch (error) { console.debug("Speech recognition stop ignored", error); }
            setSpeechStatus("off");
          } else {
            recognitionShouldRunRef.current = true;
            try {
              if (!recognitionRunningRef.current) speechRecognitionRef.current?.start();
            } catch (error) { console.debug("Speech recognition start ignored", error); }
            setSpeechStatus("listening");
          }
        }
      // NOTE: do NOT send audioStreamEnd here — that permanently closes the input
      // audio stream on the server. We just stop sending PCM frames while muted.
      return newVal;
    });
  }, []);

  useEffect(() => {
    // Safari may suspend WebAudio when the tab is backgrounded or the screen
    // locks. Resume on foreground instead of silently keeping a dead mic.
    const resumeOnForeground = () => {
      if (document.visibilityState !== "hidden" && audioCtxRef.current?.state === "suspended") {
        void audioCtxRef.current.resume().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", resumeOnForeground);
    window.addEventListener("pageshow", resumeOnForeground);
    return () => {
      document.removeEventListener("visibilitychange", resumeOnForeground);
      window.removeEventListener("pageshow", resumeOnForeground);
      invalidateSession();
      if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
      clearSilenceWatchdog();
      stopVoiceActivityMonitor();
      stopSpeechRecognition();
      stopPlaybackSource();
      if (userFlushTimerRef.current !== null) window.clearTimeout(userFlushTimerRef.current);
      const socket = wsRef.current;
      wsRef.current = null;
      socket?.close(1000);
      streamRef.current?.getTracks().forEach(t => t.stop());
      void audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
      streamRef.current = null;
    };
  }, [stopPlaybackSource, stopSpeechRecognition, stopVoiceActivityMonitor, invalidateSession, clearSilenceWatchdog]);

  // Auto-start when navigating with autoStart=true (e.g. from custom game pages)
  const autoStartTriedRef = useRef(false);
  useEffect(() => {
    if (autoStartTriedRef.current) return;
    if (routeState?.autoStart && level && !connected && !connecting) {
      autoStartTriedRef.current = true;
      startSession(level);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  /* ── Level selection screen ── */
  if (!level) {
    return (
      <div className="min-h-screen bg-background pb-20 flex flex-col">
        <div className="px-4 pt-6 pb-3 border-b border-border flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <h1 className="text-lg font-bold text-foreground">{t("Голосовой диалог")}</h1>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center px-4 gap-6">
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="relative">
            <MiriamAvatar3D size={280} speaking={false} />
            <div className="absolute -bottom-1 -right-1 w-8 h-8 bg-green-500 rounded-full border-2 border-background flex items-center justify-center">
              <span className="text-xs">🎙</span>
            </div>
          </motion.div>
          <div className="text-center">
            <h2 className="text-xl font-bold text-foreground">{t("Ракель")}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t("Голосовой диалог на иврите в реальном времени")}</p>
            <p className="text-xs text-muted-foreground mt-2 max-w-xs">
              {L("Говорите на иврите. Если не хватает слова, попробуйте вставить русское. Расшифровку можно исправить; распознавание смешанной речи зависит от голосового сервиса.","Speak Hebrew, inserting a Russian word when needed. Edit the transcript if needed; mixed-language recognition depends on the voice service.","דברו בעברית. אם חסרה מילה, אפשר לנסות לשלב מילה ברוסית. ניתן לערוך את התמלול; הזיהוי תלוי בשירות הקולי.")}
            </p>
          </div>
          <div className="w-full max-w-sm space-y-3">
            {LEVELS.map((l) => (
              <motion.button
                key={l.id}
                whileTap={{ scale: 0.97 }}
                onClick={() => startSession(l.id)}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border bg-card hover:bg-accent transition-colors text-left"
              >
                <span className="text-2xl">{l.emoji}</span>
                <div>
                  <p className="font-semibold text-foreground">{t(l.label)}</p>
                  <p className="text-xs text-muted-foreground">{t(l.desc)}</p>
                </div>
              </motion.button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setDiagOpen(true)}
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors flex items-center gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5" />
            {t("Проверить микрофон")}
          </button>
        </div>
        <MicDiagnostics
          open={diagOpen}
          onOpenChange={setDiagOpen}
          selectedDeviceId={micDeviceId}
          onDeviceChange={setMicDeviceId}
        />
      </div>
    );
  }

  /* ── Active dialogue screen ── */
  return (
    <div className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-background">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-border px-4 pb-3 pt-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative shrink-0">
            <MiriamAvatar3D size={56} speaking={aiSpeaking} showRing={false} />
            {aiSpeaking && (
              <motion.div
                className="absolute inset-0 rounded-full border-2 border-primary pointer-events-none"
                animate={{ scale: [1, 1.2, 1], opacity: [1, 0.5, 1] }}
                transition={{ duration: 1, repeat: Infinity }}
              />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="max-w-[190px] truncate text-sm font-bold text-foreground sm:max-w-none">
              {customTitle || `${t("Ракель")} — ${t(LEVELS.find(l => l.id === level)?.label || "")}`}
            </h1>
            <p className="text-xs text-muted-foreground">
              {connecting ? t("Подключение...") : connected ? (aiSpeaking ? t("🗣 Говорит...") : speechStatus === "hearing" ? t("🎙 Слышу вас...") : t("🎧 Слушает...")) : t("Отключено")}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setDiagOpen(true)}
          aria-label={t("Проверить микрофон")}
          title={t("Проверить микрофон")}
        >
          <Settings2 className="w-5 h-5" />
        </Button>
      </div>
      <div className="flex shrink-0 justify-end border-b border-border px-4 py-2"><SpeechRateSelector variant="compact" /></div>

      {/* Compact speaking avatar in the header leaves space for the dialogue. */}
      <MicDiagnostics
        open={diagOpen}
        onOpenChange={setDiagOpen}
        selectedDeviceId={micDeviceId}
        onDeviceChange={setMicDeviceId}
      />

      {/* Error */}
      {error && (
        <div role="alert" className="mx-4 mt-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {t(error)}
        </div>
      )}

      {/* Transcript — Russian translation only */}
      <div ref={scrollRef} aria-label={t("История диалога")} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        <AnimatePresence>
          {transcript.map((line) => (
            <motion.div
              key={line.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex ${line.speaker === "user" ? "justify-end" : "justify-start"}`}
            >
              <div className={`max-w-[85%] ${line.speaker === "user" ? "items-end" : "items-start"} flex flex-col gap-0.5`}>
                {line.speaker === "miriam" && (
                  <span className="text-xs text-muted-foreground font-medium ml-1">{t("Ракель")}</span>
                )}
                <div className={`rounded-2xl px-4 py-2.5 text-sm space-y-1 ${
                  line.speaker === "user"
                    ? "bg-primary text-primary-foreground rounded-br-md"
                    : "bg-card border border-border text-foreground rounded-bl-md"
                }`}>
                  {line.hebrew && (
                    <p dir="rtl" lang="he" className="font-hebrew text-base leading-snug text-right">
                      {line.corrected ?? line.hebrew}
                    </p>
                  )}
                  {line.russian && line.corrected === undefined && (
                    <p className={`text-xs leading-snug ${
                      line.speaker === "user" ? "opacity-80" : "text-muted-foreground"
                    }`}>
                      {line.russian}
                    </p>
                  )}
                </div>
                {line.speaker === "user" && !line.reviewed && editing !== line.id && <div className="flex flex-wrap gap-2"><button type="button" className="text-xs underline min-h-9" onClick={()=>{if(reportRecognition(false))setTranscript(prev=>prev.map(item=>item.id===line.id?{...item,reviewed:true}:item));}}>{L("Распознано верно","Recognized correctly","זוהה נכון")}</button><button type="button" className="text-xs underline min-h-9" onClick={()=>{if(reportRecognition(true))setTranscript(prev=>prev.map(item=>item.id===line.id?{...item,reviewed:true}:item));}}>{L("Ошибка распознавания","Recognition error","שגיאת זיהוי")}</button></div>}
                {line.speaker === "user" && (editing === line.id ? <form className="w-full space-y-2" onSubmit={e => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  setTranscript(prev => prev.map(item => item.id === line.id ? {...item, corrected: draft.trim() === item.hebrew ? undefined : draft.trim()} : item));
                  setEditing(null);
                }}>
                  <input value={draft} onChange={e=>setDraft(e.target.value)} dir="auto" className="w-full rounded-md border p-2 text-foreground bg-background" aria-label={L("Исправить расшифровку","Edit transcript","עריכת תמלול")}/>
                  <div className="flex flex-wrap gap-2"><Button size="sm" type="submit" disabled={!draft.trim()}>{L("Сохранить текст","Save text","שמירת טקסט")}</Button><Button size="sm" type="button" variant="ghost" onClick={()=>setEditing(null)}>{L("Отмена","Cancel","ביטול")}</Button></div>
                </form> : <button type="button" className="text-xs text-muted-foreground min-h-9 underline" onClick={()=>{setDraft(line.corrected ?? line.hebrew);setEditing(line.id);}}>{line.corrected === undefined ? L("Исправить распознавание","Correct recognition","תיקון זיהוי") : L("Текст уточнён вами","Edited by you","התמלול נערך על ידך")}</button>)}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {/* Live AI text — Hebrew + translating placeholder */}
        {currentAiText && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start">
            <div className="max-w-[85%] flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground font-medium ml-1">{t("Ракель")}</span>
              <div className="rounded-2xl rounded-bl-md px-4 py-2.5 text-sm bg-card border border-border text-foreground space-y-1">
                <p dir="rtl" lang="he" className="font-hebrew text-base leading-snug text-right">
                  {currentAiText}
                </p>
                <p className="text-xs text-muted-foreground italic">{t("переводится...")}</p>
              </div>
            </div>
          </motion.div>
        )}

        {/* Live user text — Hebrew + translating placeholder */}
        {currentUserText && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-end">
            <div className="max-w-[85%]">
              <div className="rounded-2xl rounded-br-md px-4 py-2.5 text-sm bg-primary/80 text-primary-foreground space-y-1">
                <p dir="rtl" lang="he" className="font-hebrew text-base leading-snug text-right">
                  {currentUserText}
                </p>
                <p className="text-xs italic opacity-70">{t("переводится...")}</p>
              </div>
            </div>
          </motion.div>
        )}


        {!connected && !connecting && transcript.some(line=>line.speaker==="user") && <section className="rounded-xl border p-4 space-y-3">
          <h2 className="font-semibold">{L("Закрепить после разговора","Practise after the call","תרגול לאחר השיחה")}</h2>
          <p className="text-xs text-muted-foreground">{L("Уточнения расшифровки не считаются языковыми ошибками. Выберите навык для независимой проверки.","Transcript edits do not count as language errors. Choose a skill for an independent check.","עריכות תמלול אינן שגיאות שפה. בחרו מיומנות לבדיקה עצמאית.")}</p>
          <label className="block text-sm" htmlFor="dialogue-skill">{L("Что повторить?","What to practise?","מה לתרגל?")}</label>
          <select id="dialogue-skill" className="w-full rounded-md border bg-background p-2" value={recallSkill} onChange={e=>setRecallSkill(e.target.value)}>
            <option value="">{L("Автоматически","Automatic","אוטומטי")}</option>
            <option value="tense">{L("Времена глаголов","Verb tenses","זמני פועל")}</option>
            <option value="gender">{L("Согласование рода","Gender agreement","התאמת מין")}</option>
            <option value="preposition">{L("Предлоги","Prepositions","מילות יחס")}</option>
            <option value="pronoun">{L("Местоимения","Pronouns","כינויי גוף")}</option>
            <option value="syntax">{L("Порядок слов","Sentence structure","מבנה המשפט")}</option>
            <option value="binyan">{L("Биньяны","Verb patterns","בניינים")}</option>
            <option value="vocabulary">{L("Лексика","Vocabulary","אוצר מילים")}</option>
            <option value="listening">{L("Аудирование","Listening","הבנת הנשמע")}</option>
          </select>
          <Button onClick={()=>navigate("/my-course"+(recallSkill?"?skill="+recallSkill:""))}>{L("Проверить навык","Check skill","בדיקת מיומנות")}</Button>
        </section>}
        {/* Connecting state */}
        {connecting && (
          <div className="flex justify-center py-8">
            <div className="flex flex-col items-center gap-3">
              <motion.div
                className="w-16 h-16 rounded-full border-4 border-primary/30 border-t-primary"
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
              />
              <p className="text-sm text-muted-foreground">{t("Подключение к Ракель...")}</p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom controls */}
      <div className="shrink-0 border-t border-border bg-background px-4 pb-24 pt-3">
        <div className="flex items-center justify-center gap-4">
          {connected ? (
            <>
              <Button
                size="icon"
                variant={muted ? "destructive" : "outline"}
                className="w-14 h-14 rounded-full"
                onClick={toggleMute}
                aria-label={t(muted ? "Включить микрофон" : "Выключить микрофон")}
                title={t(muted ? "Включить микрофон" : "Выключить микрофон")}
              >
                {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </Button>

              <Button
                size="icon"
                variant="destructive"
                className="w-16 h-16 rounded-full"
                onClick={endSession}
                aria-label={t("Завершить разговор")}
                title={t("Завершить разговор")}
              >
                <PhoneOff className="w-7 h-7" />
              </Button>
            </>
          ) : !connecting ? (
            <Button
              size="lg"
              className="rounded-full px-8 gap-2"
              onClick={() => startSession(level)}
            >
              <Phone className="w-5 h-5" />
              {t("Позвонить Ракель")}
            </Button>
          ) : (
            <Button variant="outline" size="lg" onClick={endSession}>
              {t("Отменить подключение")}
            </Button>
          )}
        </div>
        {connected && !muted && (
          <div className="mt-3 flex flex-col items-center gap-2">
            <motion.p
              className="text-xs text-center text-muted-foreground"
              animate={{ opacity: [0.5, 1, 0.5] }}
              transition={{ duration: 2, repeat: Infinity }}
            >
              {L("🎙 Говорите на иврите, при необходимости вставляйте русские слова.", "🎙 Speak Hebrew, using Russian words if needed.", "🎙 דברו בעברית, ואפשר לשלב מילים ברוסית לפי הצורך.")}
            </motion.p>
            <div className="h-1.5 w-36 rounded-full bg-muted overflow-hidden" aria-hidden="true">
              <div
                className="h-full rounded-full bg-primary transition-all duration-100"
                style={{ width: `${Math.min(100, micLevel)}%` }}
              />
            </div>
          </div>
        )}
        {connected && muted && (
          <p className="text-xs text-center text-destructive mt-3">{t("Микрофон выключен")}</p>
        )}
      </div>
    </div>
  );
}
