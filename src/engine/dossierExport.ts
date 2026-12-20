import { TASK_PACK } from '../data/taskPack';
import { verifyAuditChain } from './auditLogger';
import type {
  CalculationResult,
  CopilotSessionState,
  ValidationResult,
  WorkflowReadiness,
} from '../types/copilot';

export interface DossierPayload {
  schemaVersion: string;
  generatedAt: string;
  disclaimer: string;
  taskPack: { id: string; version: string; title: string };
  session: {
    sessionId: string;
    workerName: string;
    workerId: string;
    startedAt: string;
    readinessStatus: WorkflowReadiness;
    completenessPct: number;
    overallConfidencePct: number;
  };
  fields: {
    fieldId: string;
    label: string;
    mandatory: boolean;
    value: string | number | null;
    unit?: string;
    status: string;
    confidence: number;
    evidenceIds: string[];
    confidenceBreakdown: string[];
    resolvedByNote?: string;
  }[];
  calculations: CalculationResult[];
  validationRules: ValidationResult[];
  contradictions: CopilotSessionState['contradictions'];
  escalations: CopilotSessionState['escalations'];
  evidenceRegister: {
    id: string;
    type: string;
    label: string;
    stepId: string;
    sourceOrigin: string;
    timestamp: string;
    qualityGate?: string;
    metrics?: Record<string, string | number | boolean | undefined>;
    transcriptOriginal?: string;
  }[];
  auditTrail: {
    integrityValid: boolean;
    entryCount: number;
    entries: CopilotSessionState['auditLog'];
  };
}

export function buildDossierPayload(
  state: CopilotSessionState,
  readinessStatus: WorkflowReadiness,
  completenessPct: number,
  overallConfidencePct: number,
  calculations: CalculationResult[],
  validationRules: ValidationResult[]
): DossierPayload {
  const integrity = verifyAuditChain(state.auditLog);
  return {
    schemaVersion: '1.0',
    generatedAt: new Date().toISOString(),
    disclaimer: TASK_PACK.screeningDisclaimer,
    taskPack: {
      id: TASK_PACK.id,
      version: TASK_PACK.version,
      title: TASK_PACK.title,
    },
    session: {
      sessionId: state.sessionId,
      workerName: state.workerName,
      workerId: state.workerId,
      startedAt: state.startedAt,
      readinessStatus,
      completenessPct,
      overallConfidencePct,
    },
    fields: TASK_PACK.fields.map((spec) => {
      const r = state.fields[spec.id];
      return {
        fieldId: spec.id,
        label: spec.label,
        mandatory: spec.mandatory,
        value: r?.value ?? null,
        unit: spec.unit,
        status: r?.status ?? 'missing',
        confidence: r?.confidence ?? 0,
        evidenceIds: r?.evidenceIds ?? [],
        confidenceBreakdown: r?.confidenceBreakdown ?? ['No evidence captured'],
        resolvedByNote: r?.resolvedByNote,
      };
    }),
    calculations,
    validationRules,
    contradictions: state.contradictions,
    escalations: state.escalations,
    evidenceRegister: state.evidence.map((e) => ({
      id: e.id,
      type: e.type,
      label: e.label,
      stepId: e.stepId,
      sourceOrigin: e.sourceOrigin,
      timestamp: e.timestamp,
      qualityGate: e.imageQuality?.gate ?? e.audioQuality?.gate,
      metrics: e.imageQuality
        ? {
            laplacianVariance: e.imageQuality.laplacianVariance,
            sharpnessScore: e.imageQuality.sharpnessScore,
            brightness: e.imageQuality.meanBrightness,
            contrast: e.imageQuality.contrastStdDev,
            glarePct: e.imageQuality.glarePct,
          }
        : e.audioQuality
        ? {
            locale: e.audioQuality.locale,
            snrDb: e.audioQuality.estimatedSnrDb,
            durationSec: e.audioQuality.durationSec,
          }
        : undefined,
      transcriptOriginal: e.transcriptOriginal,
    })),
    auditTrail: {
      integrityValid: integrity.valid,
      entryCount: state.auditLog.length,
      entries: state.auditLog,
    },
  };
}

function esc(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrintableHtmlDossier(payload: DossierPayload): string {
  const fieldRows = payload.fields
    .map(
      (f) => `<tr>
        <td><strong>${esc(f.label)}</strong>${f.mandatory ? ' *' : ''}</td>
        <td>${f.value === null ? '<em>Missing</em>' : `${esc(f.value)} ${esc(f.unit ?? '')}`}</td>
        <td><span class="badge st-${esc(f.status)}">${esc(f.status.toUpperCase())}</span></td>
        <td>${f.confidence}%</td>
        <td>${esc(f.evidenceIds.join(', ') || '—')}</td>
      </tr>`
    )
    .join('');

  const ruleRows = payload.validationRules
    .map(
      (r) => `<tr>
        <td><code>${esc(r.id)}</code></td>
        <td><strong>${esc(r.title)}</strong><div class="sub">${esc(r.formulaOrRule)}</div></td>
        <td><span class="badge rl-${esc(r.status)}">${esc(r.status)}</span></td>
        <td>${esc(r.message)}</td>
      </tr>`
    )
    .join('');

  const calcRows = payload.calculations
    .map(
      (c) => `<tr>
        <td><code>${esc(c.id)}</code></td>
        <td><strong>${esc(c.label)}</strong><div class="sub">${esc(c.formula)}</div></td>
        <td><strong>${c.value === null ? 'BLOCKED' : `${c.value} ${esc(c.unit)}`}</strong></td>
        <td>${esc(c.note)}</td>
      </tr>`
    )
    .join('');

  const escRows =
    payload.escalations.length === 0
      ? `<tr><td colspan="5"><em>No manual or guardrail escalations logged.</em></td></tr>`
      : payload.escalations
          .map(
            (e) => `<tr>
              <td><code>${esc(e.id)}</code></td>
              <td><span class="badge sev-${esc(e.severity)}">${esc(e.severity)}</span></td>
              <td><strong>${esc(e.category)}</strong><div class="sub">Route: ${esc(e.recommendedRole)}</div></td>
              <td>${esc(e.triggerText)}</td>
              <td>${esc(e.safeNextAction)}</td>
            </tr>`
          )
          .join('');

  const conflictRows =
    payload.contradictions.length === 0
      ? `<tr><td colspan="4"><em>No contradictions detected.</em></td></tr>`
      : payload.contradictions
          .map(
            (c) => `<tr>
              <td><code>${esc(c.id)}</code></td>
              <td><strong>${esc(c.fieldLabel)}</strong></td>
              <td>${esc(c.status)}</td>
              <td>${esc(c.description)}${c.resolutionNote ? `<div class="sub">Note: ${esc(c.resolutionNote)}</div>` : ''}</td>
            </tr>`
          )
          .join('');

  const auditRows = payload.auditTrail.entries
    .slice(-40)
    .map(
      (a) => `<tr>
        <td><code>${esc(a.id)}</code></td>
        <td>${esc(new Date(a.timestamp).toLocaleString())}</td>
        <td>${esc(a.actor)}</td>
        <td><strong>${esc(a.action)}</strong> — ${esc(a.detail)}</td>
        <td><code>${esc(a.digest)}</code></td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Task Completion Quality Dossier — ${esc(payload.taskPack.id)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
  .disclaimer { background: #fef3c7; border: 2px solid #d97706; padding: 12px 16px; border-radius: 6px; margin-bottom: 20px; font-weight: 600; font-size: 13px; color: #78350f; }
  h1 { margin: 0 0 4px 0; font-size: 22px; }
  h2 { font-size: 15px; margin: 22px 0 8px 0; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
  .meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; font-size: 12px; }
  .meta div strong { display: block; font-size: 15px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; }
  .sub { font-size: 11px; color: #475569; margin-top: 2px; }
  .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; }
  .st-verified, .rl-PASS { background: #dcfce7; color: #166534; }
  .st-unverified, .rl-WARN { background: #fef3c7; color: #92400e; }
  .st-conflict, .st-missing, .rl-FAIL, .rl-BLOCKED_MISSING, .sev-CRITICAL { background: #fee2e2; color: #991b1b; }
  .st-escalated, .rl-ESCALATE, .sev-HIGH { background: #ffedd5; color: #9a3412; }
  .sev-MEDIUM { background: #fef3c7; color: #92400e; }
  code { background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 11px; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <div class="disclaimer">⚠ ${esc(payload.disclaimer)}</div>
  <h1>Task Completion Quality Dossier</h1>
  <p style="margin:0 0 12px 0;color:#475569;font-size:13px;">${esc(payload.taskPack.id)} v${esc(payload.taskPack.version)} — ${esc(payload.taskPack.title)} | Generated: ${esc(new Date(payload.generatedAt).toLocaleString())}</p>
  <div class="meta">
    <div>Session / Worker<strong>${esc(payload.session.workerName)} (${esc(payload.session.workerId)})</strong></div>
    <div>Readiness Status<strong>${esc(payload.session.readinessStatus.replace(/_/g, ' '))}</strong></div>
    <div>Mandatory Completeness<strong>${payload.session.completenessPct}%</strong></div>
    <div>Avg Confidence<strong>${payload.session.overallConfidencePct}%</strong></div>
  </div>
  <h2>1. Extracted Fields & Evidence Provenance</h2>
  <table><thead><tr><th>Field</th><th>Value</th><th>Status</th><th>Confidence</th><th>Evidence IDs</th></tr></thead><tbody>${fieldRows}</tbody></table>
  <h2>2. Deterministic Screening Calculations</h2>
  <table><thead><tr><th>ID</th><th>Calculation & Formula</th><th>Result</th><th>Note</th></tr></thead><tbody>${calcRows}</tbody></table>
  <h2>3. Validation Rules & Quality Gates</h2>
  <table><thead><tr><th>Rule</th><th>Check & Formula</th><th>Status</th><th>Finding</th></tr></thead><tbody>${ruleRows}</tbody></table>
  <h2>4. Contradictions & Conflicts</h2>
  <table><thead><tr><th>ID</th><th>Field</th><th>Status</th><th>Detail</th></tr></thead><tbody>${conflictRows}</tbody></table>
  <h2>5. Expert Escalation Packet (Out-of-Authority & Flagged Risks)</h2>
  <table><thead><tr><th>Ticket</th><th>Severity</th><th>Category & Route</th><th>Trigger</th><th>Safe Next Action</th></tr></thead><tbody>${escRows}</tbody></table>
  <h2>6. Auditable Trail (Chain Integrity: ${payload.auditTrail.integrityValid ? 'VALID' : 'BROKEN'})</h2>
  <table><thead><tr><th>ID</th><th>Timestamp</th><th>Actor</th><th>Action & Detail</th><th>Digest</th></tr></thead><tbody>${auditRows}</tbody></table>
</body>
</html>`;
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
