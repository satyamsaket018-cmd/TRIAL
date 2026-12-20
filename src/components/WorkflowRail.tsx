import { AlertTriangle, Check, Camera, FileText, Mic, ShieldAlert } from 'lucide-react';
import { SAMPLE_PHOTOS, TASK_PACK, VOICE_SCENARIOS, type SamplePhotoAsset, type VoiceScenario } from '../data/taskPack';
import type { EvidenceItem, FieldRecord, LanguageMode } from '../types/copilot';

interface WorkflowRailProps {
  currentStepId: string;
  language: LanguageMode;
  fields: Record<string, FieldRecord>;
  evidence: EvidenceItem[];
  completenessPct: number;
  mandatoryAvgConf: number;
  onSelectStep: (stepId: string) => void;
  onLoadJobCard: () => void;
  onLoadSamplePhoto: (sample: SamplePhotoAsset) => void;
  onPlayVoiceScenario: (scenario: VoiceScenario) => void;
}

export function WorkflowRail({
  currentStepId,
  language,
  fields,
  evidence,
  completenessPct,
  mandatoryAvgConf,
  onSelectStep,
  onLoadJobCard,
  onLoadSamplePhoto,
  onPlayVoiceScenario,
}: WorkflowRailProps) {
  const getStepStatus = (stepId: string) => {
    const spec = TASK_PACK.steps.find((s) => s.id === stepId)!;
    const stepFields = spec.fieldIds.map((id) => fields[id]).filter(Boolean);
    const hasConflict = stepFields.some((f) => f.status === 'conflict');
    const stepPhotos = evidence.filter((e) => e.type === 'photo' && e.stepId === stepId);
    const hasRejected = stepPhotos.some((p) => p.imageQuality?.gate.startsWith('REJECT'));
    const allFieldsPresent = stepFields.length > 0 && stepFields.every((f) => f.status !== 'missing');
    const photosSatisfied = spec.requiredPhotoSlots.every((slot) =>
      evidence.some((e) => e.type === 'photo' && e.slot === slot && !e.imageQuality?.gate.startsWith('REJECT'))
    );
    if (hasConflict || hasRejected) return 'issue';
    if ((spec.fieldIds.length > 0 && allFieldsPresent && photosSatisfied) || (stepId === 'S7' && completenessPct === 100)) {
      return 'done';
    }
    return 'pending';
  };

  return (
    <aside className="rail-pane">
      {/* Progress Summary */}
      <div className="card">
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary)', textTransform: 'uppercase' }}>
              Task Completeness
            </span>
            <span className="mono" style={{ fontWeight: 700, color: completenessPct === 100 ? 'var(--ok)' : 'var(--accent)' }}>
              {completenessPct}%
            </span>
          </div>
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{
                width: `${completenessPct}%`,
                background: completenessPct === 100 ? 'var(--ok)' : 'var(--accent)',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--ink-muted)' }}>
            <span>Avg Confidence (captured)</span>
            <strong className="mono" style={{ color: 'var(--ink-primary)' }}>{mandatoryAvgConf}%</strong>
          </div>
        </div>
      </div>

      {/* Checklist Steps */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ink-muted)', marginBottom: 6, paddingLeft: 4 }}>
          Organizer Checklist ({TASK_PACK.id})
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {TASK_PACK.steps.map((step) => {
            const st = getStepStatus(step.id);
            const active = currentStepId === step.id;
            return (
              <button
                key={step.id}
                className={`step-item ${active ? 'active' : ''}`}
                onClick={() => onSelectStep(step.id)}
              >
                <span className={`step-num ${active ? 'active' : st === 'done' ? 'done' : st === 'issue' ? 'issue' : ''}`}>
                  {st === 'done' && !active ? <Check size={12} /> : st === 'issue' && !active ? <AlertTriangle size={11} /> : step.order}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: active ? 700 : 600, color: 'var(--ink-primary)' }}>
                    {step.title[language]}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)', lineHeight: 1.3 }}>
                    {step.objective[language]}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Stress & Replay Triggers */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><Mic size={13} /> Quick Evidence / Stress</span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button className="btn btn-sm" style={{ justifyContent: 'flex-start' }} onClick={onLoadJobCard}>
            <FileText size={13} /> Load Job Card JC-PUN-2041
          </button>

          <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--ink-muted)', marginTop: 4, textTransform: 'uppercase' }}>
            Voice Stress Replays (Audio + SNR)
          </div>
          {VOICE_SCENARIOS.slice(0, 5).map((sc) => (
            <button
              key={sc.id}
              className="btn btn-sm"
              style={{ justifyContent: 'flex-start', textAlign: 'left', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '6px 8px' }}
              onClick={() => onPlayVoiceScenario(sc)}
              title={sc.transcript}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600 }}>
                <Mic size={11} /> {sc.label}
              </span>
              <span className={`badge ${sc.isStress ? 'badge-warn' : 'badge-info'}`} style={{ fontSize: 9.5 }}>
                {sc.badge}
              </span>
            </button>
          ))}
          <button
            className="btn btn-sm btn-danger"
            style={{ justifyContent: 'flex-start', textAlign: 'left', gap: 5 }}
            onClick={() => onPlayVoiceScenario(VOICE_SCENARIOS[6])}
          >
            <ShieldAlert size={13} /> Test Out-of-Authority Request
          </button>

          <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--ink-muted)', marginTop: 4, textTransform: 'uppercase' }}>
            Sample Task-Pack Photos (CV Gate)
          </div>
          {SAMPLE_PHOTOS.map((sp) => (
            <button
              key={sp.id}
              className={`btn btn-sm ${sp.isStressBlurred ? 'btn-danger' : ''}`}
              style={{ justifyContent: 'flex-start', textAlign: 'left', gap: 5 }}
              onClick={() => onLoadSamplePhoto(sp)}
            >
              <Camera size={12} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sp.label}</span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
