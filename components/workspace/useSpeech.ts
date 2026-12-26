"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** Set when the server has no AI voice, so we go straight to the browser voice. */
let ttsDisabled = false;

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

/** Browser Web Speech API: dictation + read-aloud. Degrades gracefully when unsupported. */
export function useSpeech(onText: (t: string, final: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [supported, setSupported] = useState(false);
  const rec = useRef<RecognitionLike | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => {
    const W = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
    setSupported(Boolean(W.SpeechRecognition || W.webkitSpeechRecognition));
  }, []);

  const listen = useCallback(() => {
    const W = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) return;
    if (rec.current) {
      rec.current.stop();
      return;
    }
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      const res = Array.from(e.results);
      const text = res.map((x) => x[0].transcript).join(" ");
      cb.current(text, res[res.length - 1]?.isFinal ?? false);
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    r.onerror = () => {
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    setListening(true);
    r.start();
  }, []);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);

  const stopAll = useCallback(() => {
    tokenRef.current++;
    audioRef.current?.pause();
    audioRef.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  /** Browser voice: explicit English voice, sentence by sentence (Chrome cuts long utterances off). */
  const browserSpeak = useCallback((text: string, token: number, done: () => void) => {
    if (!("speechSynthesis" in window)) return done();
    const synth = window.speechSynthesis;
    const voices = synth.getVoices();
    const voice = voices.find((v) => /^en(-|_)/i.test(v.lang) && /natural|online|zira|aria|jenny|google/i.test(v.name)) ?? voices.find((v) => /^en/i.test(v.lang)) ?? null;
    const parts = text.match(/[^.!?\n]+[.!?]?/g)?.map((x) => x.trim()).filter(Boolean) ?? [text];
    let i = 0;
    const next = () => {
      if (token !== tokenRef.current) return;
      if (i >= parts.length) return done();
      const u = new SpeechSynthesisUtterance(parts[i++]);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? "en-US";
      u.rate = 1;
      u.volume = 1;
      u.onend = next;
      u.onerror = next;
      synth.resume(); // Chrome can be stuck "paused"
      synth.speak(u);
    };
    setTimeout(next, 120); // speaking right after cancel() is dropped by Chrome
  }, []);

  const speak = useCallback(
    async (id: string, raw: string) => {
      const wasPlaying = speakingId === id;
      stopAll();
      if (wasPlaying) {
        setSpeakingId(null);
        return;
      }
      const token = tokenRef.current;
      const text = raw.replace(/\[p\.?\s?\d+(,\s?\d+)*\]/gi, "").replace(/[-•]\s+/g, "").trim();
      setSpeakingId(id);
      const done = () => token === tokenRef.current && setSpeakingId(null);

      // 1) Natural AI voice (plays as a normal audio file — works even where the browser voice is silent)
      if (!ttsDisabled) {
        try {
          const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
          if (res.ok && token === tokenRef.current) {
            const url = URL.createObjectURL(await res.blob());
            const audio = new Audio(url);
            audioRef.current = audio;
            audio.onended = () => {
              URL.revokeObjectURL(url);
              done();
            };
            await audio.play();
            return;
          }
          if (res.status === 501) ttsDisabled = true;
        } catch {
          /* fall through to the browser voice */
        }
      }
      if (token !== tokenRef.current) return;
      // 2) Browser voice fallback
      browserSpeak(text, token, done);
    },
    [speakingId, stopAll, browserSpeak],
  );

  useEffect(() => stopAll, [stopAll]);

  return { listening, listen, speak, speakingId, supported };
}
