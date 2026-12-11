"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, Mic, Send, Square, Volume2 } from "lucide-react";
import type { VoiceCommandAction } from "@/lib/voice-parser";

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface WindowWithVoice extends Window {
  JMAdminVoice?: {
    startVoiceRecognition: () => boolean;
  };
  SpeechRecognition?: new () => BrowserSpeechRecognition;
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
}

export interface VoiceCommandBarProps {
  targetScreen: "form" | "dashboard" | "edit";
  context?: {
    gender?: string;
    category?: string;
    fabric?: string;
  };
  inventorySummary?: Array<{
    sku: string;
    name: string;
    sizes: string[];
  }>;
  onAction: (
    action: VoiceCommandAction,
    meta: { usedAi: boolean; provider?: string }
  ) => void;
  title?: string;
  examples?: string[];
  compact?: boolean;
}

function subscribeNoop() {
  return () => {};
}

function checkHasNativeApkVoice(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as WindowWithVoice).JMAdminVoice?.startVoiceRecognition);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read voice recording"));
    };
    reader.onerror = () => reject(new Error("Failed to read voice audio"));
    reader.readAsDataURL(blob);
  });
}

export function VoiceCommandBar({
  targetScreen,
  context,
  inventorySummary,
  onAction,
  title = "Speak to Gemini AI",
  examples = [
    "Men cotton shirt sky blue 499 M 3 L 2",
    "Women festive kurti 699 L 2 XL 1 feature in 3D",
  ],
  compact = false,
}: VoiceCommandBarProps) {
  const hasNativeApkVoice = useSyncExternalStore(
    subscribeNoop,
    checkHasNativeApkVoice,
    () => false
  );

  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [manualText, setManualText] = useState("");
  const [showTextBox, setShowTextBox] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const speechRef = useRef<BrowserSpeechRecognition | null>(null);
  const transcriptRef = useRef<string>("");
  const autoStopTimerRef = useRef<number | null>(null);
  const onActionRef = useRef(onAction);

  useEffect(() => {
    onActionRef.current = onAction;
  });

  const cleanupMedia = useCallback(() => {
    if (autoStopTimerRef.current !== null) {
      window.clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // Ignore already stopped recognition
      }
      speechRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const submitVoiceToAssistant = useCallback(
    async (payload: { audioDataUrl?: string; transcriptHint?: string }) => {
      const hint = (payload.transcriptHint || "").trim();
      if (!payload.audioDataUrl && !hint) {
        setErrorMessage("Didn't catch any words. Try speaking again or tap Type command.");
        return;
      }

      setProcessing(true);
      setErrorMessage(null);
      try {
        const res = await fetch("/api/admin/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "voice",
            targetScreen,
            audioDataUrl: payload.audioDataUrl,
            transcriptHint: hint,
            context: context || {},
            inventorySummary: inventorySummary?.slice(0, 60) || [],
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok || !json.action) {
          throw new Error(json.error || "Could not process voice command.");
        }

        const action = json.action as VoiceCommandAction;
        if (action.transcript) {
          setLiveTranscript(action.transcript);
        }
        setStatusMessage(action.assistantReply);
        onActionRef.current(action, {
          usedAi: Boolean(json.usedAi),
          provider: json.provider,
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Voice assistant could not respond."
        );
      } finally {
        setProcessing(false);
      }
    },
    [targetScreen, context, inventorySummary]
  );

  // Listen for native Android APK speech results (`jm-native-voice-result` / fallback error)
  const startWebMicRef = useRef<() => void>(() => {});

  useEffect(() => {
    const handleNativeResult = (ev: Event) => {
      const spoken = String((ev as CustomEvent<string>).detail || "").trim();
      setRecording(false);
      if (spoken) {
        setLiveTranscript(spoken);
        void submitVoiceToAssistant({ transcriptHint: spoken });
      }
    };

    const handleNativeError = () => {
      setRecording(false);
      startWebMicRef.current();
    };

    window.addEventListener("jm-native-voice-result", handleNativeResult);
    window.addEventListener("jm-native-voice-error", handleNativeError);
    return () => {
      window.removeEventListener("jm-native-voice-result", handleNativeResult);
      window.removeEventListener("jm-native-voice-error", handleNativeError);
      cleanupMedia();
    };
  }, [submitVoiceToAssistant, cleanupMedia]);

  const stopWebRecording = useCallback(() => {
    setRecording(false);
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
        return;
      } catch {
        // Fall through to transcript submission
      }
    }
    cleanupMedia();
    if (transcriptRef.current.trim()) {
      void submitVoiceToAssistant({ transcriptHint: transcriptRef.current.trim() });
    }
  }, [cleanupMedia, submitVoiceToAssistant]);

  const startWebMic = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setLiveTranscript("");
    transcriptRef.current = "";
    chunksRef.current = [];

    const w = window as WindowWithVoice;
    const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    let speechStarted = false;

    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = "en-IN";
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event) => {
          let assembled = "";
          for (let i = 0; i < event.results.length; i++) {
            assembled += `${event.results[i][0]?.transcript || ""} `;
          }
          const clean = assembled.trim();
          transcriptRef.current = clean;
          setLiveTranscript(clean);
        };
        rec.onerror = () => {
          // MediaRecorder handles audio capture even if SpeechRecognition errors
        };
        rec.start();
        speechRef.current = rec;
        speechStarted = true;
      } catch {
        speechRef.current = null;
      }
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      if (speechStarted) {
        setRecording(true);
        autoStopTimerRef.current = window.setTimeout(stopWebRecording, 15000);
        return;
      }
      setShowTextBox(true);
      setErrorMessage(
        "Microphone capture is unavailable on this browser. Type your spoken command below instead."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || chosenMime || "audio/webm",
        });
        const capturedText = transcriptRef.current.trim();
        cleanupMedia();
        recorderRef.current = null;

        if (blob.size > 600) {
          try {
            const audioDataUrl = await blobToDataUrl(blob);
            await submitVoiceToAssistant({
              audioDataUrl,
              transcriptHint: capturedText,
            });
            return;
          } catch {
            // Fall through to transcript-only submission
          }
        }

        await submitVoiceToAssistant({ transcriptHint: capturedText });
      };

      recorder.start(250);
      setRecording(true);
      autoStopTimerRef.current = window.setTimeout(stopWebRecording, 22000);
    } catch {
      cleanupMedia();
      if (speechStarted) {
        setRecording(true);
        return;
      }
      setShowTextBox(true);
      setErrorMessage(
        "Allow microphone access in your browser/app settings, or type the command below."
      );
    }
  }, [cleanupMedia, stopWebRecording, submitVoiceToAssistant]);

  useEffect(() => {
    startWebMicRef.current = () => {
      void startWebMic();
    };
  }, [startWebMic]);

  const handleMicToggle = () => {
    if (processing) return;
    if (recording) {
      stopWebRecording();
      return;
    }

    if (hasNativeApkVoice) {
      setErrorMessage(null);
      setStatusMessage(null);
      setLiveTranscript("");
      try {
        const started = (window as WindowWithVoice).JMAdminVoice?.startVoiceRecognition();
        if (started) {
          setRecording(true);
          return;
        }
      } catch {
        // Fall through to Web MediaRecorder
      }
    }

    void startWebMic();
  };

  const handleRunManual = () => {
    if (!manualText.trim() || processing) return;
    const text = manualText.trim();
    setLiveTranscript(text);
    setManualText("");
    void submitVoiceToAssistant({ transcriptHint: text });
  };

  return (
    <div
      className={`rounded-2xl border border-espresso/18 bg-sand/70 ${
        compact ? "p-3 sm:p-4" : "p-3.5 sm:p-5"
      } space-y-2.5`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={processing}
            aria-label={recording ? "Stop voice recording" : "Start voice command"}
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-all shadow-xs ${
              recording
                ? "bg-terracotta text-white animate-pulse"
                : "bg-espresso text-ivory hover:bg-espresso-hover"
            }`}
          >
            {processing ? (
              <Loader2 className="w-5 h-5 animate-spin shrink-0" strokeWidth={1.8} />
            ) : recording ? (
              <Square className="w-4 h-4 fill-current shrink-0" strokeWidth={1.8} />
            ) : (
              <Mic className="w-5 h-5 shrink-0" strokeWidth={1.7} />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs sm:text-sm font-semibold text-espresso">
                {recording
                  ? "Listening… speak clearly, then tap Stop"
                  : processing
                  ? "Gemini is understanding your speech…"
                  : title}
              </p>
            </div>
            <p className="text-[11px] text-cocoa leading-snug">
              Speak naturally in English or Hinglish, e.g. &ldquo;{examples[0]}&rdquo;
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={processing}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              recording
                ? "bg-terracotta text-white hover:opacity-95"
                : "bg-card border border-espresso/20 text-espresso hover:bg-blush"
            }`}
          >
            {recording ? "Stop & Apply" : hasNativeApkVoice ? "Speak (APK Mic)" : "Tap to Speak"}
          </button>

          <button
            type="button"
            onClick={() => setShowTextBox((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg bg-ivory border border-espresso/15 text-[11px] font-medium text-cocoa hover:text-espresso"
          >
            {showTextBox ? "Hide text" : "Type command"}
          </button>
        </div>
      </div>

      {liveTranscript && (
        <div className="rounded-xl bg-ivory border border-espresso/12 px-3 py-2 text-xs text-espresso flex items-start gap-2">
          <Volume2 className="w-3.5 h-3.5 text-caramel mt-0.5 shrink-0" strokeWidth={1.6} />
          <span className="min-w-0 break-words">
            <strong className="text-caramel">Heard:</strong> &ldquo;{liveTranscript}&rdquo;
          </span>
        </div>
      )}

      {showTextBox && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleRunManual();
              }
            }}
            placeholder={`Say or type e.g. "${examples[1] || examples[0]}"`}
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-card border border-espresso/20 text-xs sm:text-sm text-espresso"
          />
          <button
            type="button"
            onClick={handleRunManual}
            disabled={!manualText.trim() || processing}
            className="px-3 py-2 rounded-xl bg-espresso text-ivory text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
            <span>Run</span>
          </button>
        </div>
      )}

      {statusMessage && (
        <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-950">
          {statusMessage}
        </p>
      )}

      {errorMessage && (
        <p className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs font-medium text-amber-950">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
