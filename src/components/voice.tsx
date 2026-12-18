"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { Button, IconButton } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * Voice AI built on the browser's own engines:
 *  - SpeechRecognition (Web Speech API) for dictation
 *  - SpeechSynthesis for read-aloud
 * No audio ever leaves the browser and the mic indicator is always visible
 * while capture is active.
 */

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

function getRecognition(): SpeechRecognitionLike | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export function useSpeechInput(onTranscript: (text: string, isFinal: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef("");

  useEffect(() => {
    setSupported(Boolean(getRecognition()));
    return () => recognitionRef.current?.abort();
  }, []);

  const start = useCallback(() => {
    const recognition = getRecognition();
    if (!recognition) {
      setError("Speech recognition is not supported in this browser. Try Chrome or Edge.");
      return;
    }
    recognitionRef.current = recognition;
    transcriptRef.current = "";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = typeof navigator !== "undefined" ? navigator.language : "en-US";
    recognition.onresult = (event) => {
      let interim = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (i === event.results.length - 1 && !("isFinal" in result)) interim += text;
        else transcriptRef.current += text;
      }
      onTranscript(`${transcriptRef.current}${interim}`.trim(), false);
    };
    recognition.onerror = (event) => {
      const code = event?.error ?? "unknown";
      setError(
        code === "not-allowed" || code === "service-not-allowed"
          ? "Microphone permission was denied. Enable it in your browser settings to use voice input."
          : `Speech recognition error: ${code}`,
      );
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
      if (transcriptRef.current.trim()) onTranscript(transcriptRef.current.trim(), true);
    };
    try {
      recognition.start();
      setListening(true);
      setError(null);
    } catch {
      setListening(false);
    }
  }, [onTranscript]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  return { listening, supported, error, start, stop, clearError: () => setError(null) };
}

export function useSpeechOutput() {
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState<string | null>(null);
  const [rate, setRate] = useState(1);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    setSupported(true);
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      window.speechSynthesis.cancel();
    };
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!supported || !text.trim()) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.replace(/```[\s\S]*?```/g, " code block ").slice(0, 4000));
      const voice = voices.find((item) => item.name === voiceName) ?? voices.find((item) => item.lang.startsWith("en"));
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [supported, voices, voiceName, rate],
  );

  const cancel = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  return { speak, cancel, speaking, supported, voices, voiceName, setVoiceName, rate, setRate };
}

export function MicButton({ onTranscript, className }: { onTranscript: (text: string, isFinal: boolean) => void; className?: string }) {
  const { listening, supported, error, start, stop } = useSpeechInput(onTranscript);
  return (
    <span className="relative inline-flex items-center">
      <IconButton
        label={listening ? "Stop listening" : supported ? "Start voice input" : "Voice input not supported in this browser"}
        onClick={listening ? stop : start}
        disabled={!supported}
        className={cn(listening && "bg-danger/15 text-danger", className)}
        aria-pressed={listening}
      >
        {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
      </IconButton>
      {listening ? (
        <>
          <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-danger animate-pulse-ring" aria-hidden />
          <span className="sr-only" role="status">
            Microphone is active
          </span>
        </>
      ) : null}
      {error ? (
        <span className="absolute bottom-full left-0 mb-2 w-56 rounded-lg border border-danger/35 bg-surface p-2 text-[11px] text-danger shadow-lg" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export function SpeakButton({ text, className }: { text: string; className?: string }) {
  const { speak, cancel, speaking, supported } = useSpeechOutput();
  if (!supported) return null;
  return (
    <Button
      variant="ghost"
      size="xs"
      className={className}
      onClick={speaking ? cancel : () => speak(text)}
      aria-label={speaking ? "Stop playback" : "Read response aloud"}
      icon={speaking ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
    >
      {speaking ? "Stop" : "Listen"}
    </Button>
  );
}

export function VoiceSettingsPanel({
  enabled,
  onEnabledChange,
  onVoiceChange,
  onRateChange,
}: {
  enabled: boolean;
  onEnabledChange: (value: boolean) => void;
  onVoiceChange: (name: string) => void;
  onRateChange: (rate: number) => void;
}) {
  const { voices, voiceName, setVoiceName, rate, setRate, supported } = useSpeechOutput();
  return (
    <div className="space-y-3">
      {!supported ? (
        <p className="text-xs text-warning">This browser does not expose the Web Speech API, so voice playback is unavailable here.</p>
      ) : null}
      <label className="block text-xs font-medium text-muted" htmlFor="voice-select">
        Voice
      </label>
      <select
        id="voice-select"
        value={voiceName ?? ""}
        onChange={(event) => {
          setVoiceName(event.target.value);
          onVoiceChange(event.target.value);
        }}
        className="h-9 w-full rounded-lg border border-border bg-surface-2 px-2 text-sm text-text"
      >
        <option value="">System default</option>
        {voices.map((voice) => (
          <option key={voice.name} value={voice.name}>
            {voice.name} ({voice.lang})
          </option>
        ))}
      </select>
      <label className="block text-xs font-medium text-muted" htmlFor="voice-rate">
        Speed — {rate.toFixed(1)}×
      </label>
      <input
        id="voice-rate"
        type="range"
        min={0.5}
        max={2}
        step={0.1}
        value={rate}
        onChange={(event) => {
          const next = Number(event.target.value);
          setRate(next);
          onRateChange(next);
        }}
        className="w-full accent-[var(--primary)]"
      />
      <p className="text-[11px] text-faint">
        Voice features run locally in your browser. Nothing is recorded or uploaded, and the microphone indicator shows whenever capture is active.
      </p>
      <p className="text-[11px] text-faint">Voice enabled: {enabled ? "yes" : "no"} — toggling this off disables all read-aloud controls.</p>
      <Button variant="outline" size="xs" onClick={() => onEnabledChange(!enabled)}>
        {enabled ? "Disable voice" : "Enable voice"}
      </Button>
    </div>
  );
}
