import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCheck2,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import { TASK_PACK } from '../data/taskPack';
import {
  buildDossierPayload,
  buildPrintableHtmlDossier,
  downloadTextFile,
} from '../engine/dossierExport';
import type {
  CalculationResult,
  CopilotSessionState,
  ValidationResult,
  WorkflowReadiness,
} from '../types/copilot';

interface DossierExportViewProps {
  state: CopilotSessionState;
  readiness: WorkflowReadiness;
  completenessPct: number;
  overallConfidence: number;
  calculations: CalculationResult[];
  validations: ValidationResult[];
  onExported: (fmt: 'JSON' | 'HTML') => void;
}

export function DossierExportView({
  state,
  readiness,
  completenessPct,
  overallConfidence,
  calculations,
  validations,
  onExported,
}: DossierExportViewProps) {
  const [copied, setCopied] = useState(false);

  const payload = useMemo(
    () => buildDossierPayload(state, readiness, completenessPct, overallConfidence, calculations, validations),
    [state, readiness, completenessPct, overallConfidence, calculations, validations]
  );

  const handleDownloadJson = () => {
    downloadTextFile(
      `${TASK_PACK.id}_${state.sessionId}_dossier.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    onExported('JSON');
  };

  const handleDownloadHtml = () => {
    const html = buildPrintableHtmlDossier(payload);
    downloadTextFile(
      `${TASK_PACK.id}_${state.sessionId}_dossier.html`,
      html,
      'text/html'
    );
    onExported('HTML');
  };

  const handleCopySummary = async () => {
    const lines = [
      `TASK COMPLETION QUALITY DOSSIER — ${TASK_PACK.id} v${TASK_PACK.version}`,
      `DISCLAIMER: Screening dossier only — NOT a safety/feasibility certification.`,
      `Session: ${state.sessionId} | Worker: ${state.workerName} (${state.workerId})`,
      `Readiness: ${readiness} | Completeness: ${completenessPct}% | Avg Confidence: ${overallConfidence}%`,
      `Open Contradictions: ${state.contradictions.filter((c) => c.status === 'OPEN').length}`,
      `Escalation Tickets: ${state.escalations.length} (${state.escalations.map((e) => `${e.id}:${e.category}`).join(', ') || 'None'})`,
      `Audit Trail Entries: ${state.auditLog.length} (Chain Integrity: ${payload.auditTrail.integrityValid ? 'VALID' : 'BROKEN'})`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="page-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Export Toolbar */}
      <div className="card no-print">
        <div className="card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileCheck2 size={20} color="var(--accent)" /> Review-Ready Task Completion Quality Dossier
            </h2>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
              Session <span className="mono">{state.sessionId}</span> · Generated live from deterministic rules & linked evidence
              {state.lastExportedAt && ` · Last exported ${new Date(state.lastExportedAt).toLocaleTimeString()}`}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-sm" onClick={handleCopySummary}>
              {copied ? <Check size={13} color="var(--ok)" /> : <Copy size={13} />}
              {copied ? 'Copied!' : 'Copy Summary'}
            </button>
            <button className="btn btn-sm" onClick={() => window.print()}>
              <Printer size={13} /> Print / PDF
            </button>
            <button className="btn btn-sm" onClick={handleDownloadHtml}>
              <Download size={13} /> Export HTML
            </button>
            <button className="btn btn-primary btn-sm" onClick={handleDownloadJson}>
              <Download size={13} /> Export JSON
            </button>
          </div>
        </div>
      </div>

      {/* Mandatory Non-Certification Banner */}
      <div
        style={{
          background: '#fef3c7',
          border: '2px solid #d97706',
          borderRadius: 10,
          padding: '12px 16px',
          color: '#78350f',
          fontWeight: 600,
          fontSize: 12.5,
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
        }}
      >
        <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>{TASK_PACK.screeningDisclaimer}</div>
      </div>

      {/* Executive KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        <div className="card">
          <div className="card-body">
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Readiness State</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>{readiness.replace(/_/g, ' ')}</div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Mandatory Completeness</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: completenessPct === 100 ? 'var(--ok)' : 'var(--accent)' }}>{completenessPct}%</div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Overall Confidence</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: overallConfidence >= 75 ? 'var(--ok)' : 'var(--warn)' }}>{overallConfidence}%</div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Open Issues / Escalations</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: state.escalations.length > 0 ? 'var(--escalate)' : 'var(--ok)' }}>
              {state.contradictions.filter((c) => c.status === 'OPEN').length} / {state.escalations.length}
            </div>
          </div>
        </div>
        <div className="card">
          <div className="card-body">
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>Audit Chain Integrity</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4, color: payload.auditTrail.integrityValid ? 'var(--ok)' : 'var(--danger)' }}>
              {payload.auditTrail.integrityValid ? '✓ VALID' : '✗ BROKEN'} ({payload.auditTrail.entryCount})
            </div>
          </div>
        </div>
      </div>

      {/* Field-to-Evidence Traceability Table */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">1. Field-to-Evidence Traceability & Confidence Breakdown</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Field</th>
                <th>Value</th>
                <th>Status</th>
                <th>Confidence & Factors</th>
                <th>Supporting Evidence</th>
              </tr>
            </thead>
            <tbody>
              {payload.fields.map((f) => (
                <tr key={f.fieldId}>
                  <td>
                    <strong>{f.label}</strong>
                    {f.mandatory && <span style={{ color: 'var(--danger)' }}> *</span>}
                    <div className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>{f.fieldId}</div>
                  </td>
                  <td className="mono" style={{ fontWeight: f.value === null ? 400 : 700 }}>
                    {f.value === null ? '— MISSING —' : `${f.value}${f.unit ? ` ${f.unit}` : ''}`}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        f.status === 'verified'
                          ? 'badge-ok'
                          : f.status === 'conflict' || f.status === 'missing'
                          ? 'badge-danger'
                          : f.status === 'escalated'
                          ? 'badge-escalate'
                          : 'badge-warn'
                      }`}
                    >
                      {f.status.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ fontSize: 11.5 }}>
                    <strong className="mono">{f.confidence}%</strong>
                    <div style={{ color: 'var(--ink-muted)', marginTop: 2 }}>{f.confidenceBreakdown.join(' · ')}</div>
                  </td>
                  <td className="mono" style={{ fontSize: 11 }}>
                    {f.evidenceIds.length > 0 ? f.evidenceIds.join(', ') : 'None'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Deterministic Calculations */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">2. Deterministic Calculations (Supplied Task-Pack Rules)</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Calculation</th>
                <th>Formula</th>
                <th>Result</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {calculations.map((c) => (
                <tr key={c.id}>
                  <td className="mono" style={{ fontWeight: 700 }}>{c.id}</td>
                  <td><strong>{c.label}</strong></td>
                  <td className="mono" style={{ fontSize: 11 }}>{c.formula}</td>
                  <td className="mono" style={{ fontWeight: 700, color: c.value === null ? 'var(--danger)' : 'var(--accent)' }}>
                    {c.value === null ? 'BLOCKED' : `${c.value} ${c.unit}`}
                  </td>
                  <td style={{ fontSize: 11.5 }}>{c.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expert Escalation Packet */}
      <div className="card">
        <div className="card-header">
          <span className="card-title" style={{ color: 'var(--escalate)' }}>
            <ShieldAlert size={14} /> 3. Expert Escalation Packet ({state.escalations.length})
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Severity</th>
                <th>Category & Route</th>
                <th>Trigger / Query</th>
                <th>Safe Next Action</th>
              </tr>
            </thead>
            <tbody>
              {state.escalations.length === 0 ? (
                <tr><td colSpan={5} style={{ color: 'var(--ink-muted)' }}>No escalation tickets logged yet.</td></tr>
              ) : (
                state.escalations.map((e) => (
                  <tr key={e.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{e.id}</td>
                    <td><span className={`badge ${e.severity === 'CRITICAL' ? 'badge-danger' : 'badge-escalate'}`}>{e.severity}</span></td>
                    <td>
                      <strong>{e.category.replace(/_/g, ' ')}</strong>
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Route: {e.recommendedRole}</div>
                    </td>
                    <td style={{ fontSize: 11.5 }}>{e.triggerText}</td>
                    <td style={{ fontSize: 11.5 }}>{e.safeNextAction}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
