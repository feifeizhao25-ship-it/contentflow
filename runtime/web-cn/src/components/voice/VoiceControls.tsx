'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CN_TTS_ROUTES, hasChineseVoice, joinVoiceText, lookupCloudTtsEntitlement, micRestrictionMessage, prepareSpeechText, resolveSpeechSource, TTS_VOICE_OPTIONS, voiceLabelsZh, type TtsVoiceId } from '@/lib/voice-speech';

/**
 * 网页自己的语音控件，不照搬手机卡片。
 * 宽屏：麦克风贴在编辑框右侧，喇叭是编辑栏里的小图标。
 * 窄屏：麦克风落到输入框下方（拇指），AI 正文变成卡片，喇叭在卡片右下角。
 */

const listeners = new Set<(id: string | null) => void>();
let activeId: string | null = null;
let audio: HTMLAudioElement | null = null;
let audioUrl: string | null = null;
let recognition: { stop: () => void } | null = null;

function setActive(id: string | null) {
  activeId = id;
  listeners.forEach((listener) => listener(id));
}

function stopAudio() {
  if (audio) {
    audio.onended = null;
    audio.pause();
    audio = null;
  }
  if (audioUrl) {
    URL.revokeObjectURL(audioUrl);
    audioUrl = null;
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
}

export function stopSpeech() {
  stopAudio();
  setActive(null);
}

function useSpeechActive(id: string) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const listener = (current: string | null) => setOn(current === id);
    listeners.add(listener);
    setOn(activeId === id);
    return () => {
      listeners.delete(listener);
    };
  }, [id]);
  return on;
}

function MicIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0M12 17v4M8 21h8" />
    </svg>
  );
}

function SpeakerIcon({ stop }: { stop: boolean }) {
  return stop ? (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 10v4h4l5 4V6L8 10H4zM16 9a4 4 0 0 1 0 6M18.5 7a7 7 0 0 1 0 10" />
    </svg>
  );
}

function buttonClass(pressed: boolean, kind: 'mic' | 'speak', compact = false) {
  const tone = pressed ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-zinc-300 bg-white text-zinc-800';
  if (kind === 'mic') {
    return `inline-flex shrink-0 items-center justify-center rounded-full border h-14 w-14 md:h-10 md:w-10 ${tone}`;
  }
  if (compact) {
    return `inline-flex shrink-0 items-center justify-center rounded-full border h-9 w-auto min-w-9 gap-1 whitespace-nowrap px-2.5 md:h-8 md:px-2 ${tone}`;
  }
  return `inline-flex shrink-0 items-center justify-center rounded-full border h-12 w-12 md:h-8 md:w-8 ${tone}`;
}

export function VoiceField({ children, mic }: { children: ReactNode; mic: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-end">
      <div className="min-w-0 flex-1">{children}</div>
      <div className="flex justify-end">{mic}</div>
    </div>
  );
}

/** 窄屏是一张卡片；宽屏收成编辑器里的一行，不再保留卡片边框。 */
export function VoiceReadout({ children, speak }: { children: ReactNode; speak: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-3 md:flex-row md:items-start md:gap-3 md:rounded-none md:border-0 md:bg-transparent md:p-0">
      <div className="min-w-0 flex-1">{children}</div>
      <div className="flex justify-end">{speak}</div>
    </div>
  );
}

function speechRecognitionCtor(): (new () => Recognition) | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return host.SpeechRecognition || host.webkitSpeechRecognition;
}

export function VoiceMicButton({ onFinal }: { onFinal: (text: string) => void }) {
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState('');
  const [blocked, setBlocked] = useState('');
  const label = blocked ? voiceLabelsZh.mic : listening ? voiceLabelsZh.listening : voiceLabelsZh.mic;

  useEffect(() => {
    if (!speechRecognitionCtor()) setBlocked(voiceLabelsZh.micUnsupported);
  }, []);

  function stop() {
    recognition?.stop();
    recognition = null;
    setListening(false);
  }

  function start() {
    if (blocked) return;
    setNote('');
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      setBlocked(voiceLabelsZh.micUnsupported);
      setNote(voiceLabelsZh.micUnsupported);
      return;
    }
    stopSpeech();
    const rec = new Ctor();
    rec.lang = 'zh-CN';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript || '';
      if (text.trim()) onFinal(text);
    };
    rec.onerror = (event) => {
      const restricted = micRestrictionMessage(event.error);
      if (restricted) {
        setBlocked(restricted);
        setNote(restricted);
      } else {
        setNote(voiceLabelsZh.unsupported);
      }
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recognition = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setBlocked(voiceLabelsZh.micUnsupported);
      setNote(voiceLabelsZh.micUnsupported);
      setListening(false);
    }
  }

  const status = blocked || note;
  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" className={buttonClass(listening, 'mic')} aria-pressed={listening} aria-label={label} aria-disabled={Boolean(blocked)} disabled={Boolean(blocked)} onClick={() => (listening ? stop() : start())}>
        <MicIcon />
      </button>
      {status ? <p role="status" className="max-w-64 text-right text-xs text-red-600">{status}</p> : null}
    </div>
  );
}

export function appendVoice(current: string, spoken: string) {
  return joinVoiceText(current, spoken);
}

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results?: Array<Array<{ transcript?: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function SpeakButton({ text, compact = false }: { text: string; compact?: boolean }) {
  const id = useId();
  const playing = useSpeechActive(id);
  const [note, setNote] = useState('');
  const [voice, setVoice] = useState<TtsVoiceId>('neutral-female');
  const spoken = prepareSpeechText(text);
  const label = playing ? voiceLabelsZh.stop : voiceLabelsZh.speak;
  const empty = !text.trim();
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (activeId === id) stopSpeech();
    };
  }, [id]);

  async function loadBrowserVoices(): Promise<SpeechSynthesisVoice[]> {
    const synth = window.speechSynthesis;
    const current = synth.getVoices();
    if (current.length) return current;
    return await new Promise((resolve) => {
      const timer = window.setTimeout(() => resolve(synth.getVoices()), 400);
      const done = () => {
        window.clearTimeout(timer);
        resolve(synth.getVoices());
      };
      synth.addEventListener('voiceschanged', done, { once: true });
    });
  }

  async function speakInBrowser(notice?: string) {
    if (!alive.current) return;
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
      setNote(voiceLabelsZh.browserUnsupported);
      return;
    }
    const voices = await loadBrowserVoices();
    if (!alive.current) return;
    if (!voices.length) {
      setNote(voiceLabelsZh.noBrowserVoice);
      return;
    }
    if (!hasChineseVoice(voices)) {
      setNote(voiceLabelsZh.noChineseVoice);
      return;
    }
    try {
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.lang = 'zh-CN';
      utterance.rate = 1;
      utterance.pitch = 1;
      const chinese = voices.find((item) => hasChineseVoice([item]));
      if (chinese) utterance.voice = chinese;
      utterance.onend = () => stopSpeech();
      utterance.onerror = () => {
        stopSpeech();
        if (alive.current) setNote(voiceLabelsZh.browserUnsupported);
      };
      setActive(id);
      if (notice) setNote(notice);
      window.speechSynthesis.speak(utterance);
    } catch {
      stopSpeech();
      if (alive.current) setNote(voiceLabelsZh.browserUnsupported);
    }
  }

  async function toggle() {
    if (playing) {
      stopSpeech();
      return;
    }
    setNote('');
    stopSpeech();
    if (!spoken) {
      setNote(voiceLabelsZh.nothingToRead);
      return;
    }
    const browserAvailable = typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';
    try {
      const cloudTts = await lookupCloudTtsEntitlement((url, init) => fetch(url, init));
      if (!alive.current) return;
      const plan = await resolveSpeechSource({
        text: spoken,
        language: 'zh-CN',
        routes: CN_TTS_ROUTES,
        fetchImpl: (url, init) => fetch(url, init),
        browserAvailable,
        voice,
        cloudTts,
      });
      if (!alive.current) {
        stopSpeech();
        return;
      }
      if (plan.source === 'tts-route') {
        stopAudio();
        audioUrl = URL.createObjectURL(new Blob([plan.audio], { type: plan.contentType || 'audio/mpeg' }));
        audio = new Audio(audioUrl);
        audio.onended = () => stopSpeech();
        audio.onerror = () => {
          stopSpeech();
          void speakInBrowser(voiceLabelsZh.browserFallback);
        };
        setActive(id);
        try {
          await audio.play();
        } catch {
          stopSpeech();
          await speakInBrowser(voiceLabelsZh.browserFallback);
        }
        return;
      }
      if (plan.source === 'browser') {
        await speakInBrowser(plan.notice);
        return;
      }
      setNote(plan.source === 'unavailable' && plan.message ? plan.message : (browserAvailable ? voiceLabelsZh.notOpened : voiceLabelsZh.browserUnsupported));
    } catch {
      if (!alive.current) return;
      if (browserAvailable) {
        await speakInBrowser(voiceLabelsZh.browserFallback);
        return;
      }
      setNote(voiceLabelsZh.browserUnsupported);
    }
  }

  return (
    <div className="inline-flex max-w-full shrink-0 flex-col items-end gap-1">
      {compact ? null : (
        <label className="text-xs text-zinc-600">
          音色
          <select aria-label="朗读音色" className="ml-1 rounded border border-zinc-300 bg-white px-1 py-0.5" value={voice} onChange={(event) => setVoice(event.target.value === 'neutral-male' ? 'neutral-male' : 'neutral-female')}>
            {TTS_VOICE_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      )}
      <button
        type="button"
        className={buttonClass(playing, 'speak', compact)}
        aria-pressed={playing}
        aria-label={label}
        title={label}
        disabled={empty}
        onClick={() => void toggle()}
      >
        <SpeakerIcon stop={playing} />
        {compact ? <span className="whitespace-nowrap text-xs font-medium leading-none">{playing ? '停止' : '朗读'}</span> : null}
      </button>
      {note ? <p role="status" className={`max-w-64 text-right text-xs ${note === voiceLabelsZh.browserFallback ? 'text-zinc-600' : 'text-red-600'}`}>{note}</p> : null}
    </div>
  );
}
