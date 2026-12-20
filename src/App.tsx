import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { DossierExportView } from './components/DossierExportView';
import { EvidenceRulesView } from './components/EvidenceRulesView';
import { FieldInspectorPane } from './components/FieldInspectorPane';
import { GuidedChatPane } from './components/GuidedChatPane';
import { HeaderBar, type ActiveTab } from './components/HeaderBar';
import { StressLabAuditView } from './components/StressLabAuditView';
import { WorkflowRail } from './components/WorkflowRail';
import { TASK_PACK } from './data/taskPack';
import { useCopilotSession } from './hooks/useCopilotSession';

export function App() {
  const session = useCopilotSession();
  const [activeTab, setActiveTab] = useState<ActiveTab>('copilot');
  const [highlightedEvidenceId, setHighlightedEvidenceId] = useState<string | null>(null);

  const openConflictCount = session.state.contradictions.filter((c) => c.status === 'OPEN').length;

  const handleHighlightEvidence = (evId: string) => {
    setHighlightedEvidenceId(evId);
    setTimeout(() => {
      setHighlightedEvidenceId((curr) => (curr === evId ? null : curr));
    }, 3500);
  };

  const handleAdvanceStep = () => {
    const idx = TASK_PACK.steps.findIndex((s) => s.id === session.state.currentStepId);
    if (idx >= 0 && idx < TASK_PACK.steps.length - 1) {
      session.goToStep(TASK_PACK.steps[idx + 1].id);
    }
  };

  const handleRunDemo = () => {
    setActiveTab('copilot');
    void session.runFullStressDemo();
  };

  return (
    <div className={`app-shell ${session.state.highContrast ? 'high-contrast' : ''}`}>
      <HeaderBar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        language={session.state.language}
        setLanguage={session.setLanguage}
        highContrast={session.state.highContrast}
        toggleHighContrast={session.toggleHighContrast}
        ttsEnabled={session.state.ttsEnabled}
        toggleTts={session.toggleTts}
        readiness={session.readiness}
        openConflictCount={openConflictCount}
        escalationCount={session.state.escalations.length}
        onRunDemo={handleRunDemo}
        onReset={session.resetSession}
      />

      <div className="disclaimer-bar no-print">
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <AlertTriangle size={13} />
          Screening &amp; evidence-capture copilot ONLY — does NOT certify electrical, structural, engineering, legal, or financial conclusions.
        </span>
        <span className="mono" style={{ fontSize: 10.5 }}>
          Worker: {session.state.workerName} ({session.state.workerId}) · Session: {session.state.sessionId}
        </span>
      </div>

      {activeTab === 'copilot' && (
        <main className="copilot-workspace">
          <WorkflowRail
            currentStepId={session.state.currentStepId}
            language={session.state.language}
            fields={session.state.fields}
            evidence={session.state.evidence}
            completenessPct={session.confidenceStats.completenessPct}
            mandatoryAvgConf={session.confidenceStats.mandatoryAvg}
            onSelectStep={session.goToStep}
            onLoadJobCard={session.loadSampleJobCard}
            onLoadSamplePhoto={session.loadSamplePhoto}
            onPlayVoiceScenario={session.playVoiceScenario}
          />

          <GuidedChatPane
            currentStepId={session.state.currentStepId}
            language={session.state.language}
            messages={session.state.messages}
            evidence={session.state.evidence}
            isAnalyzingImage={session.isAnalyzingImage}
            onSendMessage={(params) => session.ingestSpeechOrNote(params)}
            onUploadPhoto={(params) => void session.ingestPhotoEvidence(params)}
            onUploadJobCard={session.ingestJobCard}
            onHighlightEvidence={(evId) => {
              handleHighlightEvidence(evId);
            }}
            onAdvanceStep={handleAdvanceStep}
          />

          <FieldInspectorPane
            language={session.state.language}
            fields={session.state.fields}
            calculations={session.calculations}
            contradictions={session.state.contradictions}
            escalations={session.state.escalations}
            overallConfidence={session.confidenceStats.overall}
            highlightedEvidenceId={highlightedEvidenceId}
            onHighlightEvidence={(evId) => {
              handleHighlightEvidence(evId);
              setActiveTab('evidence');
            }}
            onResolveContradiction={session.resolveContradiction}
            onConfirmManualField={session.confirmManualField}
          />
        </main>
      )}

      {activeTab === 'evidence' && (
        <EvidenceRulesView
          evidence={session.state.evidence}
          validations={session.validations}
          highlightedEvidenceId={highlightedEvidenceId}
          onHighlightEvidence={setHighlightedEvidenceId}
        />
      )}

      {activeTab === 'dossier' && (
        <DossierExportView
          state={session.state}
          readiness={session.readiness}
          completenessPct={session.confidenceStats.completenessPct}
          overallConfidence={session.confidenceStats.overall}
          calculations={session.calculations}
          validations={session.validations}
          onExported={session.markExported}
        />
      )}

      {activeTab === 'stress' && <StressLabAuditView auditLog={session.state.auditLog} />}
    </div>
  );
}

export default App;
