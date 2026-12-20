import {
  Activity,
  FileCheck2,
  FlaskConical,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { TASK_PACK } from '../data/taskPack';
import type { LanguageMode, WorkflowReadiness } from '../types/copilot';

export type ActiveTab = 'copilot' | 'evidence' | 'dossier' | 'stress';

interface HeaderBarProps {
  activeTab: ActiveTab;
  setActiveTab: (t: ActiveTab) => void;
  language: LanguageMode;
  setLanguage: (l: LanguageMode) => void;
  highContrast: boolean;
  toggleHighContrast: () => void;
  ttsEnabled: boolean;
  toggleTts: () => void;
  readiness: WorkflowReadiness;
  openConflictCount: number;
  escalationCount: number;
  onRunDemo: () => void;
  onReset: () => void;
}

const READINESS_META: Record<WorkflowReadiness, { label: string; cls: string }> = {
  IN_PROGRESS: { label: 'IN PROGRESS', cls: 'badge-info' },
  ISSUES_OPEN: { label: 'ISSUES OPEN', cls: 'badge-danger' },
  ESCALATED_FOR_EXPERT_REVIEW: { label: 'ESCALATED FOR REVIEW', cls: 'badge-escalate' },
  READY_FOR_EXPERT_REVIEW: { label: 'READY FOR REVIEW', cls: 'badge-ok' },
};

export function HeaderBar({
  activeTab,
  setActiveTab,
  language,
  setLanguage,
  highContrast,
  toggleHighContrast,
  ttsEnabled,
  toggleTts,
  readiness,
  openConflictCount,
  escalationCount,
  onRunDemo,
  onReset,
}: HeaderBarProps) {
  const rMeta = READINESS_META[readiness];

  return (
    <header className="top-header no-print">
      <div className="brand-group">
        <div className="brand-logo" aria-hidden="true">
          <ShieldCheck size={20} />
        </div>
        <div>
          <div className="brand-title">
            SahayakCheck
            <span className={`badge ${rMeta.cls}`}>{rMeta.label}</span>
          </div>
          <div className="brand-sub">
            <span className="mono">{TASK_PACK.id} v{TASK_PACK.version}</span>
            <span>·</span>
            <span>Field Task Reality Check Copilot</span>
          </div>
        </div>
      </div>

      <nav className="tab-nav" aria-label="Workspace views">
        <button
          className={`tab-btn ${activeTab === 'copilot' ? 'active' : ''}`}
          onClick={() => setActiveTab('copilot')}
        >
          <MessageSquare size={15} />
          Guided Copilot
        </button>
        <button
          className={`tab-btn ${activeTab === 'evidence' ? 'active' : ''}`}
          onClick={() => setActiveTab('evidence')}
        >
          <Activity size={15} />
          Evidence & Rules
          {openConflictCount > 0 && <span className="badge badge-danger">{openConflictCount}</span>}
        </button>
        <button
          className={`tab-btn ${activeTab === 'dossier' ? 'active' : ''}`}
          onClick={() => setActiveTab('dossier')}
        >
          <FileCheck2 size={15} />
          Dossier & Export
          {escalationCount > 0 && <span className="badge badge-escalate">{escalationCount}</span>}
        </button>
        <button
          className={`tab-btn ${activeTab === 'stress' ? 'active' : ''}`}
          onClick={() => setActiveTab('stress')}
        >
          <FlaskConical size={15} />
          Stress Lab & Audit
        </button>
      </nav>

      <div className="header-controls">
        <div className="lang-switch" role="group" aria-label="Language mode">
          <button className={language === 'en' ? 'active' : ''} onClick={() => setLanguage('en')}>EN</button>
          <button className={language === 'hinglish' ? 'active' : ''} onClick={() => setLanguage('hinglish')}>Hinglish</button>
          <button className={language === 'hi' ? 'active' : ''} onClick={() => setLanguage('hi')}>हिन्दी</button>
        </div>

        <button
          className={`icon-pill-btn ${ttsEnabled ? 'active' : ''}`}
          onClick={toggleTts}
          title="Toggle spoken copilot guidance (TTS)"
        >
          {ttsEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          TTS
        </button>

        <button
          className={`icon-pill-btn ${highContrast ? 'active' : ''}`}
          onClick={toggleHighContrast}
          title="Toggle high-contrast outdoor mode"
        >
          <Sun size={14} />
          A+
        </button>

        <button className="btn btn-primary btn-sm" onClick={onRunDemo} title="Populate full end-to-end demo including all stress conditions">
          <Zap size={13} />
          Load Stress Demo
        </button>

        <button className="icon-pill-btn" onClick={onReset} title="Reset session">
          <RotateCcw size={13} />
        </button>
      </div>
    </header>
  );
}
