import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileUp,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { TASK_PACK } from '../data/taskPack';
import { evaluateAudioQuality, getSpeechRecognitionCtor, type SpeechRecognitionLike } from '../engine/audioUtils';
import { generateBlurredVariant } from '../engine/imageQuality';
import type { ConversationMessage, EvidenceItem, LanguageMode } from '../types/copilot';

interface GuidedChatPaneProps {
  currentStepId: string;
  language: LanguageMode;
  messages: ConversationMessage[];
  evidence: EvidenceItem[];
  isAnalyzingImage: boolean;
  onSendMessage: (params: {
    text: string;
    type: 'voice' | 'manual_note';
    label: string;
    sourceOrigin: EvidenceItem['sourceOrigin'];
    audioQuality?: ReturnType<typeof evaluateAudioQuality>;
  }) => void;
  onUploadPhoto: (params: {
    url: string;
    label: string;
    stepId: string;
    slot: string;
    sourceOrigin: EvidenceItem['sourceOrigin'];
  }) => void;
  onUploadJobCard: (name: string, parsed: Record<string, unknown>, origin: EvidenceItem['sourceOrigin']) => void;
  onHighlightEvidence: (evidenceId: string) => void;
  onAdvanceStep: () => void;
}

export function GuidedChatPane({
  currentStepId,
  language,
  messages,
  evidence,
  isAnalyzingImage,
  onSendMessage,
  onUploadPhoto,
  onUploadJobCard,
  onHighlightEvidence,
  onAdvanceStep,
}: GuidedChatPaneProps) {
  const [draft, setDraft] = useState('');
  const [speechLocale, setSpeechLocale] = useState<'hi-IN' | 'en-IN' | 'ta-IN'>('hi-IN');
  const [isRecording, setIsRecording] = useState(false);
  const [liveLevel, setLiveLevel] = useState(0);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rmsSamplesRef = useRef<number[]>([]);
  const startTimeRef = useRef<number>(0);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const stepSpec = TASK_PACK.steps.find((s) => s.id === currentStepId) ?? TASK_PACK.steps[0];
  const stepIndex = TASK_PACK.steps.findIndex((s) => s.id === currentStepId);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const stopLiveMic = (finalTranscript?: string) => {
    setIsRecording(false);
    setLiveLevel(0);
    if (recRef.current) {
      try { recRef.current.stop(); } catch { /* ignore */ }
      recRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (finalTranscript && finalTranscript.trim()) {
      const samples = rmsSamplesRef.current;
      const durationSec = Math.max(1.2, (Date.now() - startTimeRef.current) / 1000);
      const sorted = [...samples].sort((a, b) => a - b);
      const noiseFloor = sorted.length > 4 ? sorted[Math.floor(sorted.length * 0.2)] : 0.025;
      const rmsLevel = sorted.length > 4 ? sorted[Math.floor(sorted.length * 0.85)] : 0.22;
      const clipped = sorted.some((v) => v > 0.88);
      const aq = evaluateAudioQuality({
        locale: speechLocale,
        durationSec,
        rmsLevel,
        noiseFloor,
        clipped,
      });
      onSendMessage({
        text: finalTranscript.trim(),
        type: 'voice',
        label: `Live Mic (${speechLocale})`,
        sourceOrigin: 'live_capture',
        audioQuality: aq,
      });
      setDraft('');
    }
    rmsSamplesRef.current = [];
  };

  const toggleLiveMic = async () => {
    setSpeechError(null);
    if (isRecording) {
      stopLiveMic(draft);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError('Live Web Speech API is unavailable in this browser. Use Chrome/Edge or click a Voice Stress Replay on the left rail.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = speechLocale;
      rec.continuous = true;
      rec.interimResults = true;
      let transcriptAccum = '';
      startTimeRef.current = Date.now();
      rmsSamplesRef.current = [];

      // Try Web Audio mic metering for honest SNR estimation
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          streamRef.current = stream;
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          ctx.createMediaStreamSource(stream).connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i++) {
              const v = (buf[i] - 128) / 128;
              sumSq += v * v;
            }
            const rms = Math.sqrt(sumSq / buf.length);
            rmsSamplesRef.current.push(rms);
            setLiveLevel(Math.min(100, Math.round(rms * 360)));
            requestAnimationFrame(tick);
          };
          tick();
        } catch {
          // Proceed with SpeechRecognition even if raw analyser stream is denied
        }
      }

      rec.onresult = (ev) => {
        let out = '';
        for (let i = 0; i < ev.results.length; i++) {
          out += ev.results[i][0].transcript + ' ';
        }
        transcriptAccum = out.trim();
        setDraft(transcriptAccum);
      };
      rec.onerror = (ev) => {
        setSpeechError(`Mic error: ${ev.error}. You can type or replay a stress voice scenario.`);
        stopLiveMic();
      };
      rec.onend = () => {
        if (recRef.current) {
          stopLiveMic(transcriptAccum);
        }
      };

      recRef.current = rec;
      setIsRecording(true);
      rec.start();
    } catch {
      setSpeechError('Could not start microphone capture. Check browser permissions.');
      setIsRecording(false);
    }
  };

  const handlePhotoFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const defaultSlot = stepSpec.requiredPhotoSlots[0] ?? 'site_photo';
        onUploadPhoto({
          url: reader.result,
          label: `Uploaded: ${file.name}`,
          stepId: currentStepId,
          slot: defaultSlot,
          sourceOrigin: 'user_upload',
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDocFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      try {
        if (file.name.toLowerCase().endsWith('.json')) {
          const parsed = JSON.parse(reader.result) as Record<string, unknown>;
          onUploadJobCard(file.name, parsed, 'user_upload');
        } else {
          // Parse simple key:value lines from .txt/.csv job cards
          const kv: Record<string, unknown> = {};
          for (const line of reader.result.split(/\r?\n/)) {
            const m = line.match(/^([^:=,]+)[:=,]\s*(.+)$/);
            if (m) kv[m[1].trim().toLowerCase().replace(/\s+/g, '_')] = m[2].trim();
          }
          if (Object.keys(kv).length > 0) {
            onUploadJobCard(file.name, kv, 'user_upload');
          } else {
            onSendMessage({
              text: reader.result.slice(0, 600),
              type: 'manual_note',
              label: `Document Note: ${file.name}`,
              sourceOrigin: 'user_upload',
            });
          }
        }
      } catch {
        setSpeechError(`Could not parse ${file.name} as JSON. Upload a valid JSON or key:value TXT file.`);
      }
    };
    reader.readAsText(file);
  };

  const handleTestLiveBlur = async () => {
    const base = '/samples/meter-nameplate.jpg';
    const blurredUrl = await generateBlurredVariant(base);
    onUploadPhoto({
      url: blurredUrl,
      label: 'Live Blur Stress Test (Degraded Meter Photo)',
      stepId: 'S3',
      slot: 'meter_nameplate',
      sourceOrigin: 'demo_replay',
    });
  };

  const handleSubmit = () => {
    if (!draft.trim()) return;
    onSendMessage({
      text: draft.trim(),
      type: 'manual_note',
      label: 'Typed Field Note',
      sourceOrigin: 'live_capture',
    });
    setDraft('');
  };

  const evidenceMap = new Map(evidence.map((e) => [e.id, e]));

  return (
    <section className="chat-pane">
      {/* Active Step Banner */}
      <div
        style={{
          padding: '10px 18px',
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="badge badge-info">STEP {stepSpec.order}/7</span>
            <strong style={{ fontSize: 14 }}>{stepSpec.title[language]}</strong>
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
            Expected: {stepSpec.expectedEvidence.join(' · ')}
          </div>
        </div>
        {stepIndex < TASK_PACK.steps.length - 1 && (
          <button className="btn btn-sm" onClick={onAdvanceStep}>
            Next Step ({TASK_PACK.steps[stepIndex + 1].order}/7) →
          </button>
        )}
      </div>

      {/* Conversation Thread */}
      <div className="chat-messages">
        {messages.map((msg) => {
          const ev = msg.evidenceId ? evidenceMap.get(msg.evidenceId) : undefined;
          return (
            <div key={msg.id} className={`msg-bubble msg-${msg.role}`}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {msg.role === 'guardrail' && <ShieldAlert size={15} color="#b91c1c" />}
                  {msg.role === 'system_alert' && <AlertTriangle size={14} color="#b45309" />}
                  {msg.role === 'copilot' && <Sparkles size={14} color="#1d4ed8" />}
                  <strong style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    {msg.role === 'worker'
                      ? 'Frontline Worker'
                      : msg.role === 'guardrail'
                      ? 'Authority Boundary Guardrail'
                      : msg.role === 'system_alert'
                      ? 'Quality / Integrity Alert'
                      : 'SahayakCheck Copilot'}
                  </strong>
                  {(msg.tags ?? []).map((t) => (
                    <span
                      key={t}
                      className={`badge ${
                        /REJECT|CONTRADICTION|ESCALATION|AUTHORITY/i.test(t)
                          ? 'badge-danger'
                          : /PASS|LINKED|SHARP/i.test(t)
                          ? 'badge-ok'
                          : 'badge-neutral'
                      }`}
                      style={{ fontSize: 9.5 }}
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>

              <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>

              {msg.secondaryText && (
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 12,
                    color: msg.role === 'guardrail' ? '#991b1b' : 'var(--ink-secondary)',
                    background: 'rgba(15, 23, 42, 0.04)',
                    padding: '6px 9px',
                    borderRadius: 6,
                  }}
                >
                  {msg.secondaryText}
                </div>
              )}

              {/* Inline Photo Thumbnail & Real CV Metrics */}
              {ev?.type === 'photo' && ev.imageUrl && ev.imageQuality && (
                <div
                  style={{
                    marginTop: 9,
                    display: 'flex',
                    gap: 11,
                    alignItems: 'center',
                    background: 'var(--bg-subtle)',
                    border: `1px solid ${ev.imageQuality.gate.startsWith('REJECT') ? 'var(--danger-border)' : 'var(--border-strong)'}`,
                    borderRadius: 8,
                    padding: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <img
                    src={ev.imageUrl}
                    alt={ev.label}
                    style={{
                      width: 118,
                      height: 82,
                      objectFit: 'cover',
                      borderRadius: 6,
                      border: '1px solid var(--border-subtle)',
                      cursor: 'pointer',
                    }}
                    onClick={() => onHighlightEvidence(ev.id)}
                  />
                  <div style={{ flex: 1, minWidth: 180, fontSize: 11.5 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                      {ev.imageQuality.gate.startsWith('REJECT') ? (
                        <AlertTriangle size={13} color="var(--danger)" />
                      ) : (
                        <CheckCircle2 size={13} color="var(--ok)" />
                      )}
                      {ev.label}
                      <button className="evidence-chip" onClick={() => onHighlightEvidence(ev.id)}>
                        {ev.id}
                      </button>
                    </div>
                    <div className="mono" style={{ marginTop: 4, color: 'var(--ink-secondary)', fontSize: 11 }}>
                      Laplacian var: <strong>{ev.imageQuality.laplacianVariance}</strong> · Sharpness: <strong>{ev.imageQuality.sharpnessScore}/100</strong> · Lum: <strong>{ev.imageQuality.meanBrightness}</strong> · Contrast: <strong>{ev.imageQuality.contrastStdDev}</strong> · Glare: <strong>{ev.imageQuality.glarePct}%</strong>
                    </div>
                    <div style={{ marginTop: 3, color: ev.imageQuality.gate.startsWith('REJECT') ? 'var(--danger)' : 'var(--ink-muted)' }}>
                      {ev.imageQuality.guidance[language]}
                    </div>
                  </div>
                </div>
              )}

              {/* Inline Audio Quality Bar */}
              {ev?.audioQuality && (
                <div style={{ marginTop: 7, fontSize: 11, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', color: 'var(--ink-secondary)' }}>
                  <button className="evidence-chip" onClick={() => onHighlightEvidence(ev.id)}>{ev.id}</button>
                  <span className={`badge ${ev.audioQuality.gate === 'PASS' ? 'badge-ok' : ev.audioQuality.gate === 'WARN_NOISY_AUDIO' ? 'badge-warn' : 'badge-danger'}`}>
                    {ev.audioQuality.gate} · SNR {ev.audioQuality.estimatedSnrDb} dB
                  </span>
                  {ev.audioQuality.backgroundNoiseSimulated && (
                    <span>Ambient: {ev.audioQuality.backgroundNoiseSimulated}</span>
                  )}
                </div>
              )}

              {/* Extracted Field Chips */}
              {msg.extractedSummary && msg.extractedSummary.length > 0 && (
                <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {msg.extractedSummary.map((ex, i) => (
                    <span
                      key={`${ex.fieldId}-${i}`}
                      className={`badge ${ex.confidence >= 75 ? 'badge-ok' : 'badge-warn'}`}
                      title={ex.conversionNote ?? 'Extracted field'}
                    >
                      {ex.label}: <strong>{ex.value}</strong> ({ex.confidence}%)
                      {ex.conversionNote ? ' · conv' : ''}
                    </span>
                  ))}
                </div>
              )}

              {ev && ev.type === 'document' && (
                <div style={{ marginTop: 6 }}>
                  <button className="evidence-chip" onClick={() => onHighlightEvidence(ev.id)}>
                    {ev.id} · {ev.documentName}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {isAnalyzingImage && (
          <div className="msg-bubble msg-copilot" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Loader2 size={15} className="spin" /> Running client-side Laplacian sharpness, exposure, contrast & glare analysis...
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Multimodal Capture Composer */}
      <div className="composer-area">
        {speechError && (
          <div style={{ fontSize: 11.5, color: 'var(--danger)', background: 'var(--danger-soft)', border: '1px solid var(--danger-border)', padding: '5px 9px', borderRadius: 6 }}>
            {speechError}
          </div>
        )}

        <div className="quick-actions-row">
          <select
            value={speechLocale}
            onChange={(e) => setSpeechLocale(e.target.value as 'hi-IN' | 'en-IN' | 'ta-IN')}
            aria-label="Speech locale"
            style={{ fontSize: 11.5, padding: '4px 6px', borderRadius: 6, border: '1px solid var(--border-strong)', background: 'var(--bg-subtle)' }}
          >
            <option value="hi-IN">hi-IN (Hindi/Hinglish)</option>
            <option value="en-IN">en-IN (Indian English)</option>
            <option value="ta-IN">ta-IN (Tamil-EN)</option>
          </select>

          <button className={`btn btn-sm mic-btn ${isRecording ? 'recording' : ''}`} onClick={toggleLiveMic}>
            {isRecording ? <MicOff size={13} /> : <Mic size={13} />}
            {isRecording ? `Stop Mic (${liveLevel}%)` : 'Live Voice'}
          </button>

          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={(e) => {
              handlePhotoFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button className="btn btn-sm" onClick={() => photoInputRef.current?.click()}>
            <Camera size={13} /> Upload / Snap Photo
          </button>

          <input
            ref={docInputRef}
            type="file"
            accept=".json,.txt,.csv"
            style={{ display: 'none' }}
            onChange={(e) => {
              handleDocFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button className="btn btn-sm" onClick={() => docInputRef.current?.click()}>
            <FileUp size={13} /> Upload Job Card
          </button>

          <button className="btn btn-sm btn-danger" onClick={handleTestLiveBlur} title="Generates a degraded blurred variant via Canvas and runs real Laplacian check">
            <ImagePlus size={13} /> Test Live Blur Gate
          </button>
        </div>

        <div className="composer-input-row">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              language === 'hi'
                ? 'बोलें या लिखें... उदा: "लंबाई 12 मीटर चौड़ाई 8.5 मीटर, लोड साढ़े सात किलोवाट"'
                : 'Speak or type field observations (EN / Hinglish / हिन्दी / Tamil-EN)... e.g., "lambaai barah meter, breaker battis amp"'
            }
          />
          <button className="btn btn-primary" onClick={handleSubmit} disabled={!draft.trim()}>
            <Send size={15} />
            Send
          </button>
        </div>
      </div>
    </section>
  );
}
