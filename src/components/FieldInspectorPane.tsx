import { useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Edit3,
  Link2,
  ShieldAlert,
} from 'lucide-react';
import { TASK_PACK } from '../data/taskPack';
import type {
  CalculationResult,
  ContradictionIssue,
  EscalationTicket,
  FieldRecord,
  LanguageMode,
} from '../types/copilot';

interface FieldInspectorPaneProps {
  language: LanguageMode;
  fields: Record<string, FieldRecord>;
  calculations: CalculationResult[];
  contradictions: ContradictionIssue[];
  escalations: EscalationTicket[];
  overallConfidence: number;
  highlightedEvidenceId: string | null;
  onHighlightEvidence: (evId: string) => void;
  onResolveContradiction: (conflictId: string, action: 'accept' | 'escalate', candidateId?: string, note?: string) => void;
  onConfirmManualField: (fieldId: string, value: string | number, note: string) => void;
}

export function FieldInspectorPane({
  language,
  fields,
  calculations,
  contradictions,
  escalations,
  overallConfidence,
  highlightedEvidenceId,
  onHighlightEvidence,
  onResolveContradiction,
  onConfirmManualField,
}: FieldInspectorPaneProps) {
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editNote, setEditNote] = useState('');
  const [conflictNote, setConflictNote] = useState<Record<string, string>>({});

  const openConflicts = contradictions.filter((c) => c.status === 'OPEN');

  const submitManualEdit = (fieldId: string) => {
    const spec = TASK_PACK.fields.find((f) => f.id === fieldId);
    if (!spec || editValue.trim() === '') return;
    const val = spec.type === 'number' ? Number(editValue) : editValue.trim();
    if (spec.type === 'number' && Number.isNaN(val)) return;
    onConfirmManualField(fieldId, val, editNote.trim() || 'Direct worker measurement verified on site');
    setEditingFieldId(null);
    setEditValue('');
    setEditNote('');
  };

  return (
    <aside className="inspector-pane">
      {/* Confidence Meter */}
      <div className="card">
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink-secondary)' }}>
              Overall Dossier Confidence
            </span>
            <span
              className="mono"
              style={{
                fontWeight: 700,
                fontSize: 14,
                color: overallConfidence >= 75 ? 'var(--ok)' : overallConfidence >= 45 ? 'var(--warn)' : 'var(--danger)',
              }}
            >
              {overallConfidence}%
            </span>
          </div>
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{
                width: `${overallConfidence}%`,
                background: overallConfidence >= 75 ? 'var(--ok)' : overallConfidence >= 45 ? 'var(--warn)' : 'var(--danger)',
              }}
            />
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
            Penalized for missing mandatory fields, noisy audio SNR, hedge words, and unresolved contradictions.
          </div>
        </div>
      </div>

      {/* Open Contradictions */}
      {openConflicts.length > 0 && (
        <div className="card" style={{ borderColor: '#dc2626', background: '#fef2f2' }}>
          <div className="card-header" style={{ borderBottomColor: 'var(--danger-border)' }}>
            <span className="card-title" style={{ color: 'var(--danger)' }}>
              <AlertTriangle size={14} /> Open Contradictions ({openConflicts.length})
            </span>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {openConflicts.map((c) => (
              <div key={c.id} style={{ background: '#fff', border: '1px solid var(--danger-border)', borderRadius: 8, padding: 9, fontSize: 12 }}>
                <div style={{ fontWeight: 700, color: 'var(--danger)' }}>{c.fieldLabel}</div>
                <div style={{ fontSize: 11, color: 'var(--ink-secondary)', margin: '3px 0 7px' }}>{c.description}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {c.candidates.map((cand) => (
                    <div
                      key={cand.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 6,
                        padding: '4px 7px',
                        gap: 6,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong className="mono">{cand.value}</strong>{' '}
                        <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                          ({cand.sourceLabel}, {cand.confidence}%)
                        </span>
                      </div>
                      <button
                        className="btn btn-sm"
                        style={{ padding: '2px 7px', fontSize: 10.5 }}
                        onClick={() => onResolveContradiction(c.id, 'accept', cand.id, conflictNote[c.id])}
                      >
                        Accept
                      </button>
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="Optional verification note..."
                  value={conflictNote[c.id] ?? ''}
                  onChange={(e) => setConflictNote((p) => ({ ...p, [c.id]: e.target.value }))}
                  style={{ width: '100%', marginTop: 6, padding: '4px 7px', fontSize: 11, borderRadius: 5, border: '1px solid var(--border-strong)' }}
                />
                <button
                  className="btn btn-sm btn-escalate"
                  style={{ width: '100%', marginTop: 6 }}
                  onClick={() => onResolveContradiction(c.id, 'escalate', undefined, conflictNote[c.id])}
                >
                  Escalate Conflict to Expert Reviewer
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Escalation Tickets */}
      {escalations.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--escalate-border)', background: 'var(--escalate-soft)' }}>
          <div className="card-header" style={{ borderBottomColor: 'var(--escalate-border)' }}>
            <span className="card-title" style={{ color: 'var(--escalate)' }}>
              <ShieldAlert size={14} /> Expert Escalations ({escalations.length})
            </span>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {escalations.map((esc) => (
              <div key={esc.id} style={{ background: '#fff', border: '1px solid var(--escalate-border)', borderRadius: 7, padding: 8, fontSize: 11.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong className="mono">{esc.id}</strong>
                  <span className={`badge ${esc.severity === 'CRITICAL' ? 'badge-danger' : 'badge-escalate'}`}>{esc.severity}</span>
                </div>
                <div style={{ fontWeight: 700, marginTop: 3 }}>{esc.category.replace(/_/g, ' ')}</div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Route to: {esc.recommendedRole}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Extracted Fields with Bidirectional Evidence Chips */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><CheckCircle2 size={13} /> Extracted Fields & Evidence</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {TASK_PACK.fields.map((spec) => {
            const rec = fields[spec.id];
            const isHighlighted = highlightedEvidenceId && rec?.evidenceIds.includes(highlightedEvidenceId);
            const isEditing = editingFieldId === spec.id;
            const statusCls =
              rec?.status === 'verified'
                ? 'badge-ok'
                : rec?.status === 'conflict' || rec?.status === 'missing'
                ? 'badge-danger'
                : rec?.status === 'escalated'
                ? 'badge-escalate'
                : 'badge-warn';

            return (
              <div
                key={spec.id}
                style={{
                  padding: '8px 12px',
                  borderBottom: '1px solid var(--border-subtle)',
                  background: isHighlighted ? '#eff6ff' : 'transparent',
                  transition: 'background 0.2s ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {language === 'hi' ? spec.labelHi : spec.label}
                    {spec.mandatory && <span style={{ color: 'var(--danger)' }}> *</span>}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span className={`badge ${statusCls}`} style={{ fontSize: 9.5 }}>
                      {rec?.status === 'missing' ? 'MISSING' : `${rec?.confidence ?? 0}%`}
                    </span>
                    <button
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--ink-muted)', padding: 2 }}
                      title="Manually enter or verify reading"
                      onClick={() => {
                        setEditingFieldId(isEditing ? null : spec.id);
                        setEditValue(rec?.value !== null && rec?.value !== undefined ? String(rec.value) : '');
                      }}
                    >
                      <Edit3 size={12} />
                    </button>
                  </div>
                </div>

                {!isEditing ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 3, gap: 6, flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontSize: 12, color: rec?.value === null ? 'var(--ink-muted)' : 'var(--ink-primary)', fontWeight: rec?.value === null ? 400 : 700 }}>
                      {rec?.value === null || rec?.value === undefined
                        ? '— awaiting evidence —'
                        : `${rec.value}${spec.unit ? ` ${spec.unit}` : ''}`}
                    </span>
                    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                      {(rec?.evidenceIds ?? []).map((evId) => (
                        <button
                          key={evId}
                          className="evidence-chip"
                          onClick={() => onHighlightEvidence(evId)}
                          title={`Jump to evidence ${evId}`}
                        >
                          <Link2 size={9} /> {evId}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: 5, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {spec.type === 'enum' ? (
                      <select
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        style={{ padding: '4px 6px', fontSize: 12, borderRadius: 5, border: '1px solid var(--border-strong)' }}
                      >
                        <option value="">Select...</option>
                        {spec.enumValues?.map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    ) : (
                      <input
                        type={spec.type === 'number' ? 'number' : 'text'}
                        step="any"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        placeholder={`Value${spec.unit ? ` (${spec.unit})` : ''}`}
                        style={{ padding: '4px 6px', fontSize: 12, borderRadius: 5, border: '1px solid var(--border-strong)' }}
                      />
                    )}
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="Source / confirmation note"
                      style={{ padding: '4px 6px', fontSize: 11, borderRadius: 5, border: '1px solid var(--border-subtle)' }}
                    />
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button className="btn btn-primary btn-sm" onClick={() => submitManualEdit(spec.id)}>Confirm</button>
                      <button className="btn btn-sm" onClick={() => setEditingFieldId(null)}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Deterministic Calculations */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><Calculator size={13} /> Screening Calculations</span>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {calculations.map((calc) => (
            <div key={calc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, borderBottom: '1px dashed var(--border-subtle)', paddingBottom: 5 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{calc.label}</div>
                <div className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>{calc.formula}</div>
              </div>
              <strong className="mono" style={{ color: calc.value === null ? 'var(--ink-muted)' : 'var(--accent)' }}>
                {calc.value === null ? '—' : `${calc.value} ${calc.unit}`}
              </strong>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
