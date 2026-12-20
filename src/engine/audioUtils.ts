import type { AudioQualityReport, LanguageMode } from '../types/copilot';

// Build an honest AudioQualityReport from either live Web Audio measurements or replay metadata
export function evaluateAudioQuality(params: {
  locale: string;
  durationSec: number;
  rmsLevel: number;
  noiseFloor: number;
  clipped?: boolean;
  backgroundNoiseSimulated?: string;
}): AudioQualityReport {
  const safeNoise = Math.max(0.002, params.noiseFloor);
  const safeSignal = Math.max(safeNoise * 1.05, params.rmsLevel);
  const estimatedSnrDb = Number((20 * Math.log10(safeSignal / safeNoise)).toFixed(1));
  const clipped = Boolean(params.clipped);
  const notes: string[] = [];

  let gate: AudioQualityReport['gate'] = 'PASS';
  if (estimatedSnrDb < 7) {
    gate = 'REJECT_POOR_SNR';
    notes.push(`Very high background noise (SNR ${estimatedSnrDb} dB < 7 dB). Confirm extracted values carefully.`);
  } else if (estimatedSnrDb < 14) {
    gate = 'WARN_NOISY_AUDIO';
    notes.push(`Moderate field noise detected (SNR ${estimatedSnrDb} dB < 14 dB). Confidence penalty applied.`);
  } else {
    notes.push(`Clean speech signal (SNR ${estimatedSnrDb} dB).`);
  }
  if (clipped) {
    notes.push('Microphone clipping detected; worker may be speaking too close to mic.');
  }
  if (params.backgroundNoiseSimulated) {
    notes.push(`Ambient condition: ${params.backgroundNoiseSimulated}`);
  }

  return {
    locale: params.locale,
    durationSec: Number(params.durationSec.toFixed(1)),
    rmsLevel: Number(params.rmsLevel.toFixed(3)),
    noiseFloor: Number(params.noiseFloor.toFixed(3)),
    estimatedSnrDb,
    clipped,
    backgroundNoiseSimulated: params.backgroundNoiseSimulated,
    gate,
    notes,
  };
}

// Synthesize brief realistic rooftop/construction ambient noise via Web Audio API
// so live stress-condition demos actually produce audible field noise!
export function playFieldNoiseDemo(durationMs = 2200, kind: 'wind_traffic' | 'drill' = 'wind_traffic'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const bufferSize = Math.floor(ctx.sampleRate * (durationMs / 1000));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Pink-ish ambient noise (wind + urban street hum)
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      let sample = (b0 + b1 + b2 + white * 0.1848) * 0.055;
      if (kind === 'drill') {
        const t = i / ctx.sampleRate;
        sample += Math.sin(2 * Math.PI * 110 * t) * 0.08 * (Math.sin(2 * Math.PI * 7 * t) > 0 ? 1 : 0.3);
      }
      data[i] = sample;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.15);
    gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + durationMs / 1000);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    src.onended = () => ctx.close().catch(() => {});
  } catch {
    // Ignore audio context autoplay errors silently
  }
}

export function speakGuidance(text: string, language: LanguageMode, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore TTS failures in headless browsers
  }
}

export function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string; confidence?: number };
    };
  };
}
