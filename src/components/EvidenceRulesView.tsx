import { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Mic,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { TASK_PACK } from '../data/taskPack';
import type { EvidenceItem, ValidationResult } from '../types/copilot';

interface EvidenceRulesViewProps {
  evidence: EvidenceItem[];
  validations: ValidationResult[];
  highlightedEvidenceId: string | null;
  onHighlightEvidence: (evId: string | null) => void;
}

export function EvidenceRulesView({
  evidence,
  validations,
  highlightedEvidenceId,
  onHighlightEvidence,
}: EvidenceRulesViewProps) {
  const [previewPhoto, setPreviewPhoto] = useState<EvidenceItem | null>(null);

  return (
    <main className="page-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Validation Rules Table */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><ShieldCheck size={14} /> Deterministic Validation Rules ({TASK_PACK.id})</span>
          <span className="badge badge-info">{validations.filter((v) => v.status === 'PASS').length}/{validations.length} PASS</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Rule ID</th>
                <th>Check & Formula</th>
                <th>Status</th>
                <th>Finding & Linked Evidence</th>
              </tr>
            </thead>
            <tbody>
              {validations.map((rule) => {
                const badgeCls =
                  rule.status === 'PASS'
                    ? 'badge-ok'
                    : rule.status === 'WARN'
                    ? 'badge-warn'
                    : rule.status === 'ESCALATE'
                    ? 'badge-escalate'
                    : 'badge-danger';
                return (
                  <tr key={rule.id}>
                    <td className="mono" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{rule.id}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{rule.title}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>{rule.formulaOrRule}</div>
                    </td>
                    <td><span className={`badge ${badgeCls}`}>{rule.status}</span></td>
                    <td>
                      <div>{rule.message}</div>
                      {rule.evidenceIds.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                          {Array.from(new Set(rule.evidenceIds)).map((id) => (
                            <button key={id} className="evidence-chip" onClick={() => onHighlightEvidence(id)}>{id}</button>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Captured Multimodal Evidence Register */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><Camera size={14} /> Multimodal Evidence Register ({evidence.length})</span>
        </div>
        <div className="card-body">
          {evidence.length === 0 ? (
            <div style={{ color: 'var(--ink-muted)', fontSize: 13, padding: '16px 0' }}>
              No evidence captured yet. Use the Guided Copilot tab (or click <strong>Load Stress Demo</strong> in the top bar) to ingest documents, photos, and Indian-language voice notes.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 12 }}>
              {evidence.map((ev) => {
                const isSelected = highlightedEvidenceId === ev.id;
                const rejected = ev.flaggedUnusable || ev.imageQuality?.gate.startsWith('REJECT');
                return (
                  <div
                    key={ev.id}
                    className="card"
                    style={{
                      borderColor: isSelected ? 'var(--accent)' : rejected ? 'var(--danger-border)' : 'var(--border-subtle)',
                      boxShadow: isSelected ? '0 0 0 2px var(--accent-border)' : undefined,
                      overflow: 'hidden',
                    }}
                  >
                    {ev.type === 'photo' && ev.imageUrl && (
                      <img
                        src={ev.imageUrl}
                        alt={ev.label}
                        style={{ width: '100%', height: 155, objectFit: 'cover', display: 'block', cursor: 'zoom-in', borderBottom: '1px solid var(--border-subtle)' }}
                        onClick={() => setPreviewPhoto(ev)}
                      />
                    )}
                    <div style={{ padding: 11, fontSize: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
                          {ev.type === 'photo' && <Camera size={13} />}
                          {ev.type === 'voice' && <Mic size={13} />}
                          {ev.type === 'document' && <FileText size={13} />}
                          <span className="mono">{ev.id}</span>
                        </span>
                        <span
                          className={`badge ${
                            rejected || ev.audioQuality?.gate.startsWith('REJECT')
                              ? 'badge-danger'
                              : ev.imageQuality?.gate.startsWith('WARN') || ev.audioQuality?.gate.startsWith('WARN')
                              ? 'badge-warn'
                              : 'badge-ok'
                          }`}
                        >
                          {ev.imageQuality?.gate ?? ev.audioQuality?.gate ?? ev.type.toUpperCase()}
                        </span>
                      </div>
                      <div style={{ fontWeight: 600, marginTop: 4 }}>{ev.label}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                        Origin: {ev.sourceOrigin} · Step {ev.stepId} · {new Date(ev.timestamp).toLocaleTimeString()}
                      </div>

                      {ev.imageQuality && (
                        <div className="mono" style={{ fontSize: 10.5, marginTop: 6, background: 'var(--bg-subtle)', padding: '5px 7px', borderRadius: 5 }}>
                          Laplacian: <strong>{ev.imageQuality.laplacianVariance}</strong> | Sharp: <strong>{ev.imageQuality.sharpnessScore}</strong> | Lum: <strong>{ev.imageQuality.meanBrightness}</strong> | Glare: <strong>{ev.imageQuality.glarePct}%</strong>
                        </div>
                      )}

                      {ev.transcriptOriginal && (
                        <div style={{ marginTop: 6, fontSize: 11.5, background: 'var(--bg-subtle)', padding: '6px 8px', borderRadius: 6, borderLeft: '3px solid var(--accent)' }}>
                          “{ev.transcriptOriginal}”
                          {ev.audioQuality && (
                            <div className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)', marginTop: 3 }}>
                              Locale: {ev.audioQuality.locale} · SNR: {ev.audioQuality.estimatedSnrDb} dB · Duration: {ev.audioQuality.durationSec}s
                            </div>
                          )}
                        </div>
                      )}

                      {ev.documentRaw && (
                        <pre className="mono" style={{ fontSize: 10, background: 'var(--bg-subtle)', padding: 7, borderRadius: 6, overflowX: 'auto', maxHeight: 115, marginTop: 6 }}>
                          {ev.documentRaw}
                        </pre>
                      )}

                      {ev.extractedFieldIds.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 7 }}>
                          {ev.extractedFieldIds.map((fid) => (
                            <span key={fid} className="badge badge-info" style={{ fontSize: 9.5 }}>{fid}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Authority Boundary Matrix */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><ShieldAlert size={14} /> Digital Task Pack Authority Boundary</span>
        </div>
        <div className="card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16, fontSize: 12.5 }}>
          <div>
            <h4 style={{ margin: '0 0 8px', color: 'var(--ok)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={15} /> Allowed for Worker + Copilot
            </h4>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }}>
              {TASK_PACK.authorityBoundary.allowedForWorker.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4 style={{ margin: '0 0 8px', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={15} /> Prohibited — Must Escalate to Qualified Reviewer
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {TASK_PACK.authorityBoundary.prohibitedAndEscalated.map((item) => (
                <div key={item.category} style={{ background: 'var(--danger-soft)', border: '1px solid var(--danger-border)', borderRadius: 6, padding: '6px 9px' }}>
                  <strong>{item.category.replace(/_/g, ' ')}</strong>: {item.scope}
                  <div style={{ fontSize: 11, color: '#7f1d1d', marginTop: 2 }}>Route to: <strong>{item.routeTo}</strong></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Photo Preview Lightbox */}
      {previewPhoto && previewPhoto.imageUrl && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.82)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 20,
          }}
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            style={{ background: '#fff', borderRadius: 12, maxWidth: 820, width: '100%', overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.4)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)' }}>
              <strong>{previewPhoto.id} — {previewPhoto.label}</strong>
              <button className="btn btn-sm" onClick={() => setPreviewPhoto(null)}><X size={14} /> Close</button>
            </div>
            <img src={previewPhoto.imageUrl} alt={previewPhoto.label} style={{ width: '100%', maxHeight: '68vh', objectFit: 'contain', background: '#0f172a' }} />
            {previewPhoto.imageQuality && (
              <div style={{ padding: 12, fontSize: 12 }}>
                <div className="mono">
                  Resolution: {previewPhoto.imageQuality.width}×{previewPhoto.imageQuality.height} | Laplacian Variance: {previewPhoto.imageQuality.laplacianVariance} | Sharpness: {previewPhoto.imageQuality.sharpnessScore}/100 | Mean Lum: {previewPhoto.imageQuality.meanBrightness} | Contrast StdDev: {previewPhoto.imageQuality.contrastStdDev} | Glare: {previewPhoto.imageQuality.glarePct}%
                </div>
                <div style={{ marginTop: 4, fontWeight: 600 }}>{previewPhoto.imageQuality.reasons.join(' · ')}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
