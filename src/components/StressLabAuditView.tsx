import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FlaskConical,
  History,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { verifyAuditChain } from '../engine/auditLogger';
import { downloadTextFile } from '../engine/dossierExport';
import { executeStressTestSuite } from '../engine/stressTestSuite';
import type { AuditEvent, StressTestResult } from '../types/copilot';

interface StressLabAuditViewProps {
  auditLog: AuditEvent[];
}

export function StressLabAuditView({ auditLog }: StressLabAuditViewProps) {
  const [results, setResults] = useState<StressTestResult[]>(() => executeStressTestSuite());
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const passedCount = results.filter((r) => r.passed).length;
  const integrity = useMemo(() => verifyAuditChain(auditLog), [auditLog]);

  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLog.filter((e) => {
      if (actorFilter !== 'all' && e.actor !== actorFilter) return false;
      if (!q) return true;
      return (
        e.action.toLowerCase().includes(q) ||
        e.detail.toLowerCase().includes(q) ||
        e.digest.toLowerCase().includes(q)
      );
    });
  }, [auditLog, actorFilter, search]);

  const actors = Array.from(new Set(auditLog.map((e) => e.actor)));

  const handleRerun = () => {
    setResults(executeStressTestSuite());
  };

  const handleExportTests = () => {
    downloadTextFile(
      'sahayakcheck_stress_test_report.json',
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          total: results.length,
          passed: passedCount,
          passRatePct: Math.round((passedCount / results.length) * 100),
          results,
        },
        null,
        2
      ),
      'application/json'
    );
  };

  return (
    <main className="page-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Live Automated Stress Test Suite */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><FlaskConical size={14} /> Automated Stress Test Suite & Outcome Report</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className={`badge ${passedCount === results.length ? 'badge-ok' : 'badge-danger'}`}>
              {passedCount}/{results.length} PASSED ({Math.round((passedCount / results.length) * 100)}%)
            </span>
            <button className="btn btn-sm" onClick={handleExportTests}>
              <Download size={13} /> Export Report
            </button>
            <button className="btn btn-primary btn-sm" onClick={handleRerun}>
              <Play size={13} /> Re-Run All Tests
            </button>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Stress Condition & Test</th>
                <th>Category</th>
                <th>Result</th>
                <th>Expected vs Actual</th>
                <th>Latency</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.id}>
                  <td className="mono" style={{ fontWeight: 700 }}>{r.id}</td>
                  <td>
                    <strong>{r.name}</strong>
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>{r.notes}</div>
                  </td>
                  <td><span className="badge badge-neutral">{r.category.replace(/_/g, ' ')}</span></td>
                  <td>
                    <span className={`badge ${r.passed ? 'badge-ok' : 'badge-danger'}`}>
                      {r.passed ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                      {r.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </td>
                  <td style={{ fontSize: 11.5 }}>
                    <div><strong>Exp:</strong> {r.expected}</div>
                    <div style={{ color: 'var(--ink-secondary)' }}><strong>Act:</strong> {r.actual}</div>
                  </td>
                  <td className="mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{r.latencyMs} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Chained Audit Trail */}
      <div className="card">
        <div className="card-header">
          <span className="card-title"><History size={14} /> Auditable Trail ({auditLog.length} events)</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`badge ${integrity.valid ? 'badge-ok' : 'badge-danger'}`}>
              <ShieldCheck size={11} /> Chain {integrity.valid ? 'VALID' : `BROKEN @ ${integrity.brokenAtIndex}`}
            </span>
            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              style={{ fontSize: 11.5, padding: '4px 7px', borderRadius: 6, border: '1px solid var(--border-strong)' }}
            >
              <option value="all">All actors</option>
              {actors.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <input
              type="text"
              placeholder="Search audit events..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ fontSize: 11.5, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-strong)', minWidth: 180 }}
            />
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action & Detail</th>
                <th>Evidence</th>
                <th>Chained Digest</th>
              </tr>
            </thead>
            <tbody>
              {[...filteredAudit].reverse().map((e) => (
                <tr key={e.id}>
                  <td className="mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{e.id}</td>
                  <td className="mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{new Date(e.timestamp).toLocaleTimeString()}</td>
                  <td><span className="badge badge-info">{e.actor}</span></td>
                  <td style={{ fontSize: 12 }}>
                    <strong>{e.action}</strong>
                    <div style={{ color: 'var(--ink-secondary)', marginTop: 1 }}>{e.detail}</div>
                  </td>
                  <td className="mono" style={{ fontSize: 10.5 }}>{(e.evidenceIds ?? []).join(', ') || '—'}</td>
                  <td className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>{e.digest}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
