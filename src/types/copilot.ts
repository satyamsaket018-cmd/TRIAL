export type LanguageMode = 'en' | 'hinglish' | 'hi';

export type FieldStatus =
  | 'missing'
  | 'verified'
  | 'unverified'
  | 'conflict'
  | 'rejected_quality'
  | 'escalated';

export type EvidenceType = 'voice' | 'photo' | 'document' | 'manual_note';

export type QualityGateStatus =
  | 'PASS'
  | 'WARN_LOW_CONTRAST'
  | 'WARN_NOISY_AUDIO'
  | 'REJECT_BLURRED'
  | 'REJECT_DARK'
  | 'REJECT_OVEREXPOSED'
  | 'REJECT_GLARE'
  | 'REJECT_LOW_RES'
  | 'REJECT_POOR_SNR';

export type RuleStatus =
  | 'PASS'
  | 'WARN'
  | 'FAIL'
  | 'BLOCKED_MISSING'
  | 'ESCALATE';

export type WorkflowReadiness =
  | 'IN_PROGRESS'
  | 'ISSUES_OPEN'
  | 'ESCALATED_FOR_EXPERT_REVIEW'
  | 'READY_FOR_EXPERT_REVIEW';

export type EscalationCategory =
  | 'ELECTRICAL_SAFETY'
  | 'STRUCTURAL_SAFETY'
  | 'ENGINEERING_FEASIBILITY'
  | 'REGULATORY_LEGAL'
  | 'FINANCIAL_COMMERCIAL';

export interface LocalizedText {
  en: string;
  hinglish: string;
  hi: string;
}

export interface ChecklistStepSpec {
  id: string;
  order: number;
  title: LocalizedText;
  objective: LocalizedText;
  prompt: LocalizedText;
  expectedEvidence: string[];
  fieldIds: string[];
  requiredPhotoSlots: string[];
}

export interface FieldSpec {
  id: string;
  label: string;
  labelHi: string;
  stepId: string;
  unit?: string;
  type: 'string' | 'number' | 'enum' | 'boolean';
  enumValues?: string[];
  mandatory: boolean;
  tolerance?: number;
  description: string;
  min?: number;
  max?: number;
}

export interface TaskPackSpec {
  id: string;
  version: string;
  title: string;
  subtitle: string;
  issuedBy: string;
  effectiveDate: string;
  screeningDisclaimer: string;
  calculationConstants: {
    areaPerKwpM2: number;
    powerFactor: number;
    voltageTolerancePct: number;
    singlePhaseMaxKw: number;
    earthingMaxOhm: number;
    parapetMinHeightM: number;
  };
  authorityBoundary: {
    allowedForWorker: string[];
    prohibitedAndEscalated: { category: EscalationCategory; scope: string; routeTo: string }[];
  };
  steps: ChecklistStepSpec[];
  fields: FieldSpec[];
}

export interface ImageQualityReport {
  width: number;
  height: number;
  laplacianVariance: number; // Higher = sharper
  meanBrightness: number; // 0-255
  contrastStdDev: number; // 0-128
  glarePct: number; // % pixels > 248
  sharpnessScore: number; // normalized 0-100
  gate: QualityGateStatus;
  reasons: string[];
  guidance: LocalizedText;
  analyzedAt: string;
}

export interface AudioQualityReport {
  locale: string;
  durationSec: number;
  rmsLevel: number;
  noiseFloor: number;
  estimatedSnrDb: number;
  clipped: boolean;
  backgroundNoiseSimulated?: string;
  gate: QualityGateStatus;
  notes: string[];
}

export interface EvidenceItem {
  id: string;
  type: EvidenceType;
  stepId: string;
  slot?: string;
  label: string;
  timestamp: string;
  sourceOrigin: 'live_capture' | 'user_upload' | 'task_pack_manifest' | 'demo_replay';
  // Photo
  imageUrl?: string;
  imageQuality?: ImageQualityReport;
  manifestObservations?: Record<string, string | number>;
  // Voice / Note
  transcriptOriginal?: string;
  transcriptGloss?: string;
  detectedLanguage?: 'en-IN' | 'hi-IN' | 'hinglish' | 'ta-en' | 'mixed';
  audioQuality?: AudioQualityReport;
  // Document
  documentName?: string;
  documentRaw?: string;
  parsedKv?: Record<string, string | number>;
  // Provenance summary
  extractedFieldIds: string[];
  notes?: string;
  flaggedUnusable?: boolean;
}

export interface FieldCandidate {
  id: string;
  value: string | number;
  rawText: string;
  evidenceId: string;
  sourceType: EvidenceType;
  sourceLabel: string;
  confidence: number; // 0-100
  confidenceReasons: string[];
  conversionNote?: string;
  timestamp: string;
  span?: { start: number; end: number };
}

export interface FieldRecord {
  fieldId: string;
  value: string | number | null;
  status: FieldStatus;
  confidence: number; // 0-100
  confidenceBreakdown: string[];
  candidates: FieldCandidate[];
  evidenceIds: string[];
  resolvedByNote?: string;
  resolvedAt?: string;
}

export interface CalculationResult {
  id: string;
  label: string;
  formula: string;
  inputs: Record<string, string | number>;
  value: number | null;
  unit: string;
  status: 'COMPUTED' | 'BLOCKED_MISSING';
  note: string;
}

export interface ValidationResult {
  id: string;
  title: string;
  formulaOrRule: string;
  status: RuleStatus;
  message: string;
  fieldIds: string[];
  evidenceIds: string[];
  severity: 'info' | 'warning' | 'critical';
}

export interface ContradictionIssue {
  id: string;
  fieldId: string;
  fieldLabel: string;
  status: 'OPEN' | 'RESOLVED_ACCEPTED' | 'ESCALATED_TO_EXPERT';
  severity: 'critical' | 'warning';
  description: string;
  candidates: FieldCandidate[];
  resolutionNote?: string;
  resolvedAt?: string;
}

export interface EscalationTicket {
  id: string;
  category: EscalationCategory;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  recommendedRole: string;
  triggerSource: 'guardrail_query' | 'rule_engine' | 'worker_manual';
  triggerText: string;
  reason: string;
  safeNextAction: string;
  linkedEvidenceIds: string[];
  linkedRuleIds: string[];
  status: 'OPEN_FOR_REVIEW' | 'ACKNOWLEDGED';
  createdAt: string;
}

export interface ConversationMessage {
  id: string;
  role: 'copilot' | 'worker' | 'system_alert' | 'guardrail';
  stepId: string;
  timestamp: string;
  text: string;
  secondaryText?: string;
  evidenceId?: string;
  extractedSummary?: { fieldId: string; label: string; value: string | number; confidence: number; conversionNote?: string }[];
  escalationId?: string;
  tags?: string[];
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: 'worker' | 'copilot-parser' | 'cv-quality-gate' | 'audio-gate' | 'rule-engine' | 'authority-guardrail' | 'system';
  action: string;
  detail: string;
  stepId?: string;
  evidenceIds?: string[];
  digest: string;
}

export interface StressTestResult {
  id: string;
  name: string;
  category: 'indian_language' | 'audio_noise' | 'image_quality' | 'missing_evidence' | 'contradiction' | 'validation_calc' | 'authority_guardrail';
  passed: boolean;
  expected: string;
  actual: string;
  latencyMs: number;
  notes: string;
}

export interface CopilotSessionState {
  sessionId: string;
  taskPackId: string;
  startedAt: string;
  workerName: string;
  workerId: string;
  currentStepId: string;
  language: LanguageMode;
  highContrast: boolean;
  ttsEnabled: boolean;
  evidence: EvidenceItem[];
  fields: Record<string, FieldRecord>;
  contradictions: ContradictionIssue[];
  escalations: EscalationTicket[];
  messages: ConversationMessage[];
  auditLog: AuditEvent[];
  lastExportedAt?: string;
  manualResolutionNotes: Record<string, string>;
}
