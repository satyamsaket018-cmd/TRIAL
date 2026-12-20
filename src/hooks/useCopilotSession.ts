import { useCallback, useEffect, useMemo, useState } from 'react';
import { SAMPLE_JOB_CARD, SAMPLE_PHOTOS, TASK_PACK, type SamplePhotoAsset, type VoiceScenario } from '../data/taskPack';
import { createAuditEvent } from '../engine/auditLogger';
import { evaluateAudioQuality, playFieldNoiseDemo, speakGuidance } from '../engine/audioUtils';
import { buildEscalationTicket, checkAuthorityGuardrail } from '../engine/authorityGuardrail';
import { parseCodeMixedInput } from '../engine/codeMixedParser';
import { analyzeImageQuality } from '../engine/imageQuality';
import {
  computeOverallConfidence,
  computeWorkflowReadiness,
  recomputeContradictions,
  runCalculations,
  runValidationRules,
  syncFieldRecord,
} from '../engine/validationEngine';
import type {
  AudioQualityReport,
  ConversationMessage,
  CopilotSessionState,
  EvidenceItem,
  FieldCandidate,
  FieldRecord,
  LanguageMode,
} from '../types/copilot';

const STORAGE_KEY = 'sahayakcheck_session_v1';

function buildEmptyFields(): Record<string, FieldRecord> {
  const out: Record<string, FieldRecord> = {};
  for (const f of TASK_PACK.fields) {
    out[f.id] = {
      fieldId: f.id,
      value: null,
      status: 'missing',
      confidence: 0,
      confidenceBreakdown: ['No supporting evidence captured yet'],
      candidates: [],
      evidenceIds: [],
    };
  }
  return out;
}

function createInitialState(): CopilotSessionState {
  const startedAt = new Date().toISOString();
  const welcomeStep = TASK_PACK.steps[0];
  const initialAudit = createAuditEvent([], {
    actor: 'system',
    action: 'SESSION_INITIALIZED',
    detail: `Initialized Task Pack ${TASK_PACK.id} v${TASK_PACK.version} (${TASK_PACK.title}). Screening-only disclaimer active.`,
    stepId: welcomeStep.id,
  });

  const messages: ConversationMessage[] = [
    {
      id: 'MSG-001',
      role: 'system_alert',
      stepId: 'S1',
      timestamp: startedAt,
      text: TASK_PACK.screeningDisclaimer,
      tags: ['AUTHORITY BOUNDARY', 'NO CERTIFICATION'],
    },
    {
      id: 'MSG-002',
      role: 'copilot',
      stepId: 'S1',
      timestamp: startedAt,
      text: welcomeStep.prompt.en,
      secondaryText: welcomeStep.prompt.hinglish,
      tags: ['STEP 1/7', 'GUIDED WORKFLOW'],
    },
  ];

  return {
    sessionId: `SES-${Math.floor(10000 + Math.random() * 90000)}`,
    taskPackId: TASK_PACK.id,
    startedAt,
    workerName: 'Rakesh Kulkarni',
    workerId: 'FW-PUN-118',
    currentStepId: 'S1',
    language: 'hinglish',
    highContrast: false,
    ttsEnabled: false,
    evidence: [],
    fields: buildEmptyFields(),
    contradictions: [],
    escalations: [],
    messages,
    auditLog: [initialAudit],
    manualResolutionNotes: {},
  };
}

function recomputeAll(state: CopilotSessionState, extraManual?: { fieldId: string; value: string | number; note: string }) {
  // Gather all candidates from existing field records
  const candidatesByField: Record<string, FieldCandidate[]> = {};
  for (const spec of TASK_PACK.fields) {
    candidatesByField[spec.id] = state.fields[spec.id]?.candidates ?? [];
  }

  // First build temp records for contradiction detection
  const tempFields: Record<string, FieldRecord> = {};
  for (const spec of TASK_PACK.fields) {
    tempFields[spec.id] = {
      fieldId: spec.id,
      value: null,
      status: 'missing',
      confidence: 0,
      confidenceBreakdown: [],
      candidates: candidatesByField[spec.id],
      evidenceIds: [],
    };
  }
  const contradictions = recomputeContradictions(tempFields, state.contradictions);

  const manualResolutions: Record<string, { value: string | number; note: string; at: string }> = {};
  for (const spec of TASK_PACK.fields) {
    const prev = state.fields[spec.id];
    if (prev?.resolvedByNote && prev.value !== null && prev.resolvedAt) {
      manualResolutions[spec.id] = { value: prev.value, note: prev.resolvedByNote, at: prev.resolvedAt };
    }
  }
  if (extraManual) {
    manualResolutions[extraManual.fieldId] = {
      value: extraManual.value,
      note: extraManual.note,
      at: new Date().toISOString(),
    };
  }

  const nextFields: Record<string, FieldRecord> = {};
  for (const spec of TASK_PACK.fields) {
    nextFields[spec.id] = syncFieldRecord(
      spec.id,
      candidatesByField[spec.id],
      contradictions,
      manualResolutions[spec.id]
    );
  }

  return { fields: nextFields, contradictions };
}

export function useCopilotSession() {
  const [state, setState] = useState<CopilotSessionState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CopilotSessionState;
        if (parsed && parsed.taskPackId === TASK_PACK.id && parsed.fields) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return createInitialState();
  });

  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors (e.g., huge base64 images)
    }
  }, [state]);

  const calculations = useMemo(() => runCalculations(state.fields), [state.fields]);
  const validations = useMemo(
    () => runValidationRules(state.fields, state.evidence, state.contradictions, calculations),
    [state.fields, state.evidence, state.contradictions, calculations]
  );
  const confidenceStats = useMemo(() => computeOverallConfidence(state.fields), [state.fields]);
  const readiness = useMemo(
    () => computeWorkflowReadiness(validations, state.escalations, state.contradictions, confidenceStats.completenessPct),
    [validations, state.escalations, state.contradictions, confidenceStats.completenessPct]
  );

  const appendCandidates = (
    current: Record<string, FieldRecord>,
    newHits: {
      fieldId: string;
      value: string | number;
      rawText: string;
      evidenceId: string;
      sourceType: EvidenceItem['type'];
      sourceLabel: string;
      confidence: number;
      confidenceReasons: string[];
      conversionNote?: string;
      span?: { start: number; end: number };
    }[]
  ): Record<string, FieldRecord> => {
    const next = { ...current };
    const ts = new Date().toISOString();
    for (const h of newHits) {
      const prev = next[h.fieldId];
      if (!prev) continue;
      const cand: FieldCandidate = {
        id: `CND-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        value: h.value,
        rawText: h.rawText,
        evidenceId: h.evidenceId,
        sourceType: h.sourceType,
        sourceLabel: h.sourceLabel,
        confidence: h.confidence,
        confidenceReasons: h.confidenceReasons,
        conversionNote: h.conversionNote,
        timestamp: ts,
        span: h.span,
      };
      next[h.fieldId] = {
        ...prev,
        candidates: [...prev.candidates, cand],
      };
    }
    return next;
  };

  const setLanguage = useCallback((lang: LanguageMode) => {
    setState((s) => ({ ...s, language: lang }));
  }, []);

  const toggleHighContrast = useCallback(() => {
    setState((s) => ({ ...s, highContrast: !s.highContrast }));
  }, []);

  const toggleTts = useCallback(() => {
    setState((s) => ({ ...s, ttsEnabled: !s.ttsEnabled }));
  }, []);

  const goToStep = useCallback((stepId: string) => {
    const spec = TASK_PACK.steps.find((st) => st.id === stepId);
    if (!spec) return;
    setState((s) => {
      if (s.currentStepId === stepId) return s;
      const audit = createAuditEvent(s.auditLog, {
        actor: 'worker',
        action: 'STEP_CHANGED',
        detail: `Moved workflow to ${spec.id}: ${spec.title.en}`,
        stepId,
      });
      const promptText = spec.prompt[s.language];
      speakGuidance(promptText, s.language, s.ttsEnabled);
      return {
        ...s,
        currentStepId: stepId,
        messages: [
          ...s.messages,
          {
            id: `MSG-${String(s.messages.length + 1).padStart(3, '0')}`,
            role: 'copilot',
            stepId,
            timestamp: new Date().toISOString(),
            text: promptText,
            tags: [`STEP ${spec.order}/7`],
          },
        ],
        auditLog: [...s.auditLog, audit],
      };
    });
  }, []);

  const ingestSpeechOrNote = useCallback(
    (params: {
      text: string;
      type: 'voice' | 'manual_note';
      label: string;
      sourceOrigin: EvidenceItem['sourceOrigin'];
      audioQuality?: AudioQualityReport;
      stepId?: string;
    }) => {
      const trimmed = params.text.trim();
      if (!trimmed) return;

      setState((s) => {
        const targetStepId = params.stepId ?? s.currentStepId;
        const evId = `EV-${String(s.evidence.length + 1).padStart(3, '0')}`;
        const parsed = parseCodeMixedInput(trimmed, params.audioQuality);
        const guardrail = checkAuthorityGuardrail(trimmed);

        const ev: EvidenceItem = {
          id: evId,
          type: params.type,
          stepId: targetStepId,
          label: params.label,
          timestamp: new Date().toISOString(),
          sourceOrigin: params.sourceOrigin,
          transcriptOriginal: trimmed,
          transcriptGloss: parsed.glossEn,
          detectedLanguage: parsed.detectedLanguage,
          audioQuality: params.audioQuality,
          extractedFieldIds: parsed.extractions.map((e) => e.fieldId),
        };

        let nextFields = appendCandidates(
          s.fields,
          parsed.extractions.map((hit) => ({
            fieldId: hit.fieldId,
            value: hit.value,
            rawText: hit.rawText,
            evidenceId: evId,
            sourceType: params.type,
            sourceLabel: params.label,
            confidence: hit.confidence,
            confidenceReasons: hit.confidenceReasons,
            conversionNote: hit.conversionNote,
            span: hit.span,
          }))
        );

        const reconciled = recomputeAll({ ...s, fields: nextFields });
        nextFields = reconciled.fields;
        const nextContradictions = reconciled.contradictions;

        const nextAudit = [...s.auditLog];
        nextAudit.push(
          createAuditEvent(nextAudit, {
            actor: params.audioQuality ? 'audio-gate' : 'worker',
            action: params.type === 'voice' ? 'VOICE_CAPTURED' : 'NOTE_RECORDED',
            detail: `${params.label} [${parsed.detectedLanguage}]${params.audioQuality ? ` SNR=${params.audioQuality.estimatedSnrDb}dB (${params.audioQuality.gate})` : ''} — "${trimmed.slice(0, 90)}"`,
            stepId: targetStepId,
            evidenceIds: [evId],
          })
        );

        if (parsed.extractions.length > 0) {
          nextAudit.push(
            createAuditEvent(nextAudit, {
              actor: 'copilot-parser',
              action: 'FIELDS_EXTRACTED',
              detail: `Extracted ${parsed.extractions.length} field(s): ${parsed.extractions.map((x) => `${x.fieldId}=${x.value} (${x.confidence}%)`).join(', ')}`,
              stepId: targetStepId,
              evidenceIds: [evId],
            })
          );
        }

        const newMessages: ConversationMessage[] = [
          ...s.messages,
          {
            id: `MSG-${String(s.messages.length + 1).padStart(3, '0')}`,
            role: 'worker',
            stepId: targetStepId,
            timestamp: ev.timestamp,
            text: trimmed,
            secondaryText: parsed.detectedLanguage !== 'en-IN' ? parsed.glossEn : undefined,
            evidenceId: evId,
            extractedSummary: parsed.extractions.map((x) => {
              const spec = TASK_PACK.fields.find((f) => f.id === x.fieldId);
              return {
                fieldId: x.fieldId,
                label: spec?.label ?? x.fieldId,
                value: x.value,
                confidence: x.confidence,
                conversionNote: x.conversionNote,
              };
            }),
            tags: [
              params.type === 'voice' ? 'VOICE' : 'NOTE',
              parsed.detectedLanguage.toUpperCase(),
              ...(params.audioQuality ? [`SNR ${params.audioQuality.estimatedSnrDb}dB`] : []),
            ],
          },
        ];

        const nextEscalations = [...s.escalations];

        // Guardrail response if out-of-authority request detected
        if (guardrail.triggered && guardrail.category && guardrail.severity && guardrail.recommendedRole && guardrail.safeNextAction && guardrail.refusalText) {
          const ticket = buildEscalationTicket(nextEscalations.length, {
            category: guardrail.category,
            severity: guardrail.severity,
            recommendedRole: guardrail.recommendedRole,
            triggerSource: 'guardrail_query',
            triggerText: trimmed,
            reason: `Matched prohibited conclusion phrases: ${guardrail.matchedPhrases.join(', ')}`,
            safeNextAction: guardrail.safeNextAction,
            linkedEvidenceIds: [evId, ...s.evidence.filter((x) => x.stepId === targetStepId).map((x) => x.id)],
            linkedRuleIds: guardrail.category === 'ELECTRICAL_SAFETY' ? ['VR-06', 'VR-07'] : ['VR-10'],
          });
          nextEscalations.push(ticket);
          nextAudit.push(
            createAuditEvent(nextAudit, {
              actor: 'authority-guardrail',
              action: 'OUT_OF_AUTHORITY_BLOCKED',
              detail: `Blocked ${guardrail.category} (${guardrail.severity}); created ${ticket.id} routed to ${guardrail.recommendedRole}.`,
              stepId: targetStepId,
              evidenceIds: [evId],
            })
          );
          const refText = guardrail.refusalText[s.language];
          speakGuidance(refText, s.language, s.ttsEnabled);
          newMessages.push({
            id: `MSG-${String(newMessages.length + 1).padStart(3, '0')}`,
            role: 'guardrail',
            stepId: targetStepId,
            timestamp: new Date().toISOString(),
            text: refText,
            secondaryText: `Safe next step: ${guardrail.safeNextAction}`,
            escalationId: ticket.id,
            tags: ['ESCALATION REQUIRED', guardrail.category, ticket.id],
          });
        } else {
          // Helpful copilot acknowledgment showing extractions, noise warnings, missing mentions, or new conflicts
          const newOpenConflicts = nextContradictions.filter(
            (c) => c.status === 'OPEN' && !s.contradictions.some((old) => old.id === c.id && old.status === 'OPEN')
          );
          const lines: string[] = [];
          if (parsed.extractions.length > 0) {
            lines.push(`Captured ${parsed.extractions.length} field(s) linked to ${evId}.`);
          } else {
            lines.push(`Saved note ${evId}. No structured numeric field matched — you can confirm values manually or add another observation.`);
          }
          if (params.audioQuality && params.audioQuality.gate === 'REJECT_POOR_SNR') {
            lines.push(`Audio Quality Alert: High background noise (SNR ${params.audioQuality.estimatedSnrDb} dB). A confidence penalty was applied — please verify values or re-record in a quieter spot.`);
          } else if (params.audioQuality && params.audioQuality.gate === 'WARN_NOISY_AUDIO') {
            lines.push(`Moderate noise detected (SNR ${params.audioQuality.estimatedSnrDb} dB). Verify extracted numbers.`);
          }
          if (parsed.missingMentions.length > 0) {
            lines.push(`Flagged as MISSING/PENDING (will NOT fabricate): ${parsed.missingMentions.join('; ')}.`);
          }
          if (newOpenConflicts.length > 0) {
            lines.push(`CONTRADICTION DETECTED on ${newOpenConflicts.map((c) => c.fieldLabel).join(', ')}! Both observations are preserved for resolution or expert review.`);
          }
          if (newOpenConflicts.length > 0) {
            nextAudit.push(
              createAuditEvent(nextAudit, {
                actor: 'rule-engine',
                action: 'CONTRADICTION_DETECTED',
                detail: newOpenConflicts.map((c) => c.description).join(' | '),
                stepId: targetStepId,
                evidenceIds: [evId],
              })
            );
          }
          const replyText = lines.join(' ');
          speakGuidance(replyText, s.language, s.ttsEnabled);
          newMessages.push({
            id: `MSG-${String(newMessages.length + 1).padStart(3, '0')}`,
            role: newOpenConflicts.length > 0 ? 'system_alert' : 'copilot',
            stepId: targetStepId,
            timestamp: new Date().toISOString(),
            text: replyText,
            tags: newOpenConflicts.length > 0 ? ['CONTRADICTION', 'VR-09'] : ['LINKED'],
          });
        }

        return {
          ...s,
          evidence: [...s.evidence, ev],
          fields: nextFields,
          contradictions: nextContradictions,
          escalations: nextEscalations,
          messages: newMessages,
          auditLog: nextAudit,
        };
      });
    },
    []
  );

  const playVoiceScenario = useCallback(
    (scenario: VoiceScenario) => {
      if (scenario.noiseKind) {
        playFieldNoiseDemo(2200, scenario.noiseKind);
      }
      const aq = evaluateAudioQuality({
        locale: scenario.locale,
        durationSec: scenario.durationSec,
        rmsLevel: scenario.rmsLevel,
        noiseFloor: scenario.noiseFloor,
        backgroundNoiseSimulated: scenario.noiseDesc,
      });
      ingestSpeechOrNote({
        text: scenario.transcript,
        type: 'voice',
        label: `Voice Replay: ${scenario.label}`,
        sourceOrigin: 'demo_replay',
        audioQuality: aq,
        stepId: scenario.stepId,
      });
    },
    [ingestSpeechOrNote]
  );

  const ingestPhotoEvidence = useCallback(
    async (params: {
      url: string;
      label: string;
      stepId: string;
      slot: string;
      sourceOrigin: EvidenceItem['sourceOrigin'];
      manifestObservations?: Record<string, string | number>;
    }) => {
      setIsAnalyzingImage(true);
      try {
        const quality = await analyzeImageQuality(params.url);
        const passed = !quality.gate.startsWith('REJECT');

        setState((s) => {
          const evId = `EV-${String(s.evidence.length + 1).padStart(3, '0')}`;
          const obsEntries = passed && params.manifestObservations ? Object.entries(params.manifestObservations) : [];
          const ev: EvidenceItem = {
            id: evId,
            type: 'photo',
            stepId: params.stepId,
            slot: params.slot,
            label: params.label,
            timestamp: new Date().toISOString(),
            sourceOrigin: params.sourceOrigin,
            imageUrl: params.url,
            imageQuality: quality,
            manifestObservations: params.manifestObservations,
            extractedFieldIds: obsEntries.map(([k]) => k),
            flaggedUnusable: !passed,
          };

          let nextFields = s.fields;
          if (obsEntries.length > 0) {
            nextFields = appendCandidates(
              s.fields,
              obsEntries.map(([fieldId, val]) => ({
                fieldId,
                value: val,
                rawText: `Task-pack manifest for ${params.label}: ${val}`,
                evidenceId: evId,
                sourceType: 'photo',
                sourceLabel: params.label,
                confidence: quality.gate === 'WARN_LOW_CONTRAST' ? 76 : 92,
                confidenceReasons: [
                  `Photo quality gate: ${quality.gate} (Laplacian ${quality.laplacianVariance}, Sharpness ${quality.sharpnessScore}/100)`,
                  'Source: Verified Task Pack photo manifest (no hallucinated OCR)',
                ],
              }))
            );
          }

          const reconciled = recomputeAll({ ...s, fields: nextFields });
          const nextAudit = [...s.auditLog];
          nextAudit.push(
            createAuditEvent(nextAudit, {
              actor: 'cv-quality-gate',
              action: passed ? 'PHOTO_ACCEPTED' : 'PHOTO_REJECTED_QUALITY',
              detail: `${params.label} → ${quality.gate} (Laplacian var ${quality.laplacianVariance}, brightness ${quality.meanBrightness}, contrast ${quality.contrastStdDev}, glare ${quality.glarePct}%)`,
              stepId: params.stepId,
              evidenceIds: [evId],
            })
          );

          const newOpenConflicts = reconciled.contradictions.filter(
            (c) => c.status === 'OPEN' && !s.contradictions.some((old) => old.id === c.id && old.status === 'OPEN')
          );

          const msgText = passed
            ? `Photo "${params.label}" PASSED quality gate (${quality.gate}, Sharpness ${quality.sharpnessScore}/100, Laplacian ${quality.laplacianVariance}).${
                obsEntries.length > 0
                  ? ` Linked ${obsEntries.length} verified manifest field(s).`
                  : ' Please confirm any numeric reading visible on the photo manually (copilot never guesses readings from arbitrary uploads).'
              }${newOpenConflicts.length > 0 ? ` CONTRADICTION detected on ${newOpenConflicts.map((c) => c.fieldLabel).join(', ')}!` : ''}`
            : `PHOTO REJECTED (${quality.gate}): ${quality.reasons.join('; ')}. ${quality.guidance[s.language]}`;

          speakGuidance(msgText, s.language, s.ttsEnabled);

          return {
            ...s,
            evidence: [...s.evidence, ev],
            fields: reconciled.fields,
            contradictions: reconciled.contradictions,
            messages: [
              ...s.messages,
              {
                id: `MSG-${String(s.messages.length + 1).padStart(3, '0')}`,
                role: passed ? (newOpenConflicts.length > 0 ? 'system_alert' : 'copilot') : 'system_alert',
                stepId: params.stepId,
                timestamp: ev.timestamp,
                text: msgText,
                evidenceId: evId,
                tags: passed ? ['PHOTO PASS', `SHARP ${quality.sharpnessScore}%`] : ['PHOTO REJECTED', quality.gate],
              },
            ],
            auditLog: nextAudit,
          };
        });
      } finally {
        setIsAnalyzingImage(false);
      }
    },
    []
  );

  const loadSamplePhoto = useCallback(
    (sample: SamplePhotoAsset) =>
      ingestPhotoEvidence({
        url: sample.url,
        label: sample.label,
        stepId: sample.stepId,
        slot: sample.slot,
        sourceOrigin: 'task_pack_manifest',
        manifestObservations: sample.manifestObservations,
      }),
    [ingestPhotoEvidence]
  );

  const ingestJobCard = useCallback((docName: string, rawJson: Record<string, unknown>, origin: EvidenceItem['sourceOrigin'] = 'task_pack_manifest') => {
    setState((s) => {
      const evId = `EV-${String(s.evidence.length + 1).padStart(3, '0')}`;
      const kv: Record<string, string | number> = {};
      const mapKeys: Record<string, string> = {
        site_id: 'site_id',
        meter_number: 'meter_number',
        supply_phase: 'supply_phase',
        sanctioned_load_kw: 'sanctioned_load_kw',
        expected_breaker_rating_a: 'breaker_rating_a',
        breaker_rating_a: 'breaker_rating_a',
        roof_length_m: 'roof_length_m',
        roof_width_m: 'roof_width_m',
        obstruction_pct: 'obstruction_pct',
        earthing_ohm: 'earthing_ohm',
        measured_voltage_v: 'measured_voltage_v',
      };
      const hits: Parameters<typeof appendCandidates>[1] = [];
      for (const [k, fieldId] of Object.entries(mapKeys)) {
        const val = rawJson[k];
        if (val !== undefined && val !== null && val !== '') {
          kv[k] = typeof val === 'number' ? val : String(val);
          hits.push({
            fieldId,
            value: typeof val === 'number' ? val : String(val),
            rawText: `${docName} → ${k}: ${val}`,
            evidenceId: evId,
            sourceType: 'document',
            sourceLabel: `Job Card (${docName})`,
            confidence: 95,
            confidenceReasons: ['Issued Digital Task Pack document (primary reference)', 'Structured JSON parse — exact value'],
          });
        }
      }

      const ev: EvidenceItem = {
        id: evId,
        type: 'document',
        stepId: 'S1',
        label: `Job Card: ${docName}`,
        timestamp: new Date().toISOString(),
        sourceOrigin: origin,
        documentName: docName,
        documentRaw: JSON.stringify(rawJson, null, 2),
        parsedKv: kv,
        extractedFieldIds: hits.map((h) => h.fieldId),
      };

      const tempFields = appendCandidates(s.fields, hits);
      const reconciled = recomputeAll({ ...s, fields: tempFields });

      const audit = createAuditEvent(s.auditLog, {
        actor: 'copilot-parser',
        action: 'DOCUMENT_INGESTED',
        detail: `Parsed ${docName} (${hits.length} field references linked to ${evId}).`,
        stepId: 'S1',
        evidenceIds: [evId],
      });

      const msg: ConversationMessage = {
        id: `MSG-${String(s.messages.length + 1).padStart(3, '0')}`,
        role: 'copilot',
        stepId: 'S1',
        timestamp: ev.timestamp,
        text: `Loaded Digital Task Pack document "${docName}" (${evId}). Extracted ${hits.length} reference field(s) including Site ID ${kv.site_id ?? 'N/A'}, Meter ${kv.meter_number ?? 'N/A'}, ${kv.supply_phase ?? ''}, Load ${kv.sanctioned_load_kw ?? 'N/A'} kW.`,
        evidenceId: evId,
        tags: ['JOB CARD', 'DOCUMENT'],
      };

      return {
        ...s,
        evidence: [...s.evidence, ev],
        fields: reconciled.fields,
        contradictions: reconciled.contradictions,
        messages: [...s.messages, msg],
        auditLog: [...s.auditLog, audit],
      };
    });
  }, []);

  const loadSampleJobCard = useCallback(() => {
    ingestJobCard(SAMPLE_JOB_CARD.documentName, SAMPLE_JOB_CARD, 'task_pack_manifest');
  }, [ingestJobCard]);

  const confirmManualField = useCallback((fieldId: string, value: string | number, note: string) => {
    setState((s) => {
      const evId = `EV-${String(s.evidence.length + 1).padStart(3, '0')}`;
      const spec = TASK_PACK.fields.find((f) => f.id === fieldId);
      const ev: EvidenceItem = {
        id: evId,
        type: 'manual_note',
        stepId: spec?.stepId ?? s.currentStepId,
        label: `Worker Confirmation: ${spec?.label ?? fieldId}`,
        timestamp: new Date().toISOString(),
        sourceOrigin: 'live_capture',
        transcriptOriginal: `${spec?.label ?? fieldId} confirmed as ${value}. Reason: ${note}`,
        extractedFieldIds: [fieldId],
      };
      const withCand = appendCandidates(s.fields, [
        {
          fieldId,
          value,
          rawText: `Manual confirmation: ${value} (${note})`,
          evidenceId: evId,
          sourceType: 'manual_note',
          sourceLabel: 'Worker Confirmation',
          confidence: 88,
          confidenceReasons: [`Manually entered/confirmed by ${s.workerName}: "${note}"`],
        },
      ]);
      const reconciled = recomputeAll(
        { ...s, fields: withCand },
        { fieldId, value, note }
      );
      const audit = createAuditEvent(s.auditLog, {
        actor: 'worker',
        action: 'FIELD_CONFIRMED_MANUAL',
        detail: `Confirmed ${fieldId}=${value}. Note: "${note}"`,
        stepId: ev.stepId,
        evidenceIds: [evId],
      });
      return {
        ...s,
        evidence: [...s.evidence, ev],
        fields: reconciled.fields,
        contradictions: reconciled.contradictions,
        auditLog: [...s.auditLog, audit],
      };
    });
  }, []);

  const resolveContradiction = useCallback(
    (conflictId: string, action: 'accept' | 'escalate', chosenCandidateId?: string, note?: string) => {
      setState((s) => {
        const conflict = s.contradictions.find((c) => c.id === conflictId);
        if (!conflict) return s;

        const chosen = chosenCandidateId
          ? conflict.candidates.find((c) => c.id === chosenCandidateId)
          : conflict.candidates[0];
        const reasonNote = note?.trim() || (action === 'accept' ? `Worker verified ${chosen?.sourceLabel} reading on site.` : 'Escalated conflicting sources to reviewer.');

        const nextContradictions = s.contradictions.map((c) =>
          c.id === conflictId
            ? {
                ...c,
                status: action === 'accept' ? ('RESOLVED_ACCEPTED' as const) : ('ESCALATED_TO_EXPERT' as const),
                resolutionNote: reasonNote,
                resolvedAt: new Date().toISOString(),
              }
            : c
        );

        const nextEscalations = [...s.escalations];
        if (action === 'escalate') {
          nextEscalations.push(
            buildEscalationTicket(nextEscalations.length, {
              category: ['breaker_rating_a', 'measured_voltage_v', 'earthing_ohm'].includes(conflict.fieldId)
                ? 'ELECTRICAL_SAFETY'
                : 'ENGINEERING_FEASIBILITY',
              severity: conflict.severity === 'critical' ? 'HIGH' : 'MEDIUM',
              recommendedRole: 'Licensed Electrical Engineer / Site QA Reviewer',
              triggerSource: 'worker_manual',
              triggerText: conflict.description,
              reason: reasonNote,
              safeNextAction: 'Reviewer to compare linked source artifacts and adjudicate authoritative value before approving design.',
              linkedEvidenceIds: conflict.candidates.map((c) => c.evidenceId),
              linkedRuleIds: ['VR-09'],
            })
          );
        }

        const reconciled = recomputeAll(
          { ...s, contradictions: nextContradictions },
          action === 'accept' && chosen
            ? { fieldId: conflict.fieldId, value: chosen.value, note: reasonNote }
            : undefined
        );

        const audit = createAuditEvent(s.auditLog, {
          actor: 'worker',
          action: action === 'accept' ? 'CONTRADICTION_RESOLVED' : 'CONTRADICTION_ESCALATED',
          detail: `${conflict.fieldLabel}: ${action === 'accept' ? `Accepted ${chosen?.value} (${chosen?.sourceLabel})` : 'Escalated to expert'}. Note: "${reasonNote}"`,
          evidenceIds: conflict.candidates.map((c) => c.evidenceId),
        });

        return {
          ...s,
          fields: reconciled.fields,
          contradictions: nextContradictions,
          escalations: nextEscalations,
          auditLog: [...s.auditLog, audit],
        };
      });
    },
    []
  );

  const runFullStressDemo = useCallback(async () => {
    // Runs a clean, compelling end-to-end demo populating EVERY stress condition!
    setState(createInitialState());
    setTimeout(() => {
      ingestJobCard(SAMPLE_JOB_CARD.documentName, SAMPLE_JOB_CARD, 'task_pack_manifest');
    }, 60);

    const roofSharp = SAMPLE_PHOTOS.find((p) => p.id === 'sample-roof-overview');
    const meterBlur = SAMPLE_PHOTOS.find((p) => p.id === 'sample-meter-blurred');
    const meterSharp = SAMPLE_PHOTOS.find((p) => p.id === 'sample-meter-sharp');
    const dbPanel = SAMPLE_PHOTOS.find((p) => p.id === 'sample-db-panel');
    const roofCracks = SAMPLE_PHOTOS.find((p) => p.id === 'sample-roof-cracks');

    // Step S2: Noisy Hinglish voice + crisp roof photo
    setTimeout(() => {
      const aq = evaluateAudioQuality({
        locale: 'hi-IN',
        durationSec: 8.4,
        rmsLevel: 0.19,
        noiseFloor: 0.088,
        backgroundNoiseSimulated: 'Rooftop wind + MIDC street traffic',
      });
      ingestSpeechOrNote({
        text: 'Chhat ki lambaai barah meter aur chaurai aath point paanch meter hai. Obstruction lagbhag bees percent hai, tanki aur seedhi room ki wajah se. Parapet wall ek meter hai.',
        type: 'voice',
        label: 'Hinglish Voice (Wind Noise)',
        sourceOrigin: 'demo_replay',
        audioQuality: aq,
        stepId: 'S2',
      });
    }, 180);
    if (roofSharp) setTimeout(() => void loadSamplePhoto(roofSharp), 300);
    // Step S3: Blurred meter (rejected!) then crisp retake
    if (meterBlur) setTimeout(() => void loadSamplePhoto(meterBlur), 450);
    if (meterSharp) setTimeout(() => void loadSamplePhoto(meterSharp), 600);
    // Step S4: DB panel 16A vs contradictory Hinglish voice 32A + 2.4 ohm
    if (dbPanel) setTimeout(() => void loadSamplePhoto(dbPanel), 750);
    setTimeout(() => {
      const aq2 = evaluateAudioQuality({
        locale: 'hi-IN',
        durationSec: 6.1,
        rmsLevel: 0.24,
        noiseFloor: 0.055,
        backgroundNoiseSimulated: 'Nearby drilling noise',
      });
      ingestSpeechOrNote({
        text: 'DB panel mein main breaker battis amp laga hua hai aur earthing reading do point chaar ohm aa raha hai.',
        type: 'voice',
        label: 'Hinglish Note (Contradictory)',
        sourceOrigin: 'demo_replay',
        audioQuality: aq2,
        stepId: 'S4',
      });
    }, 900);
    // Step S5: Roof cracks photo
    if (roofCracks) setTimeout(() => void loadSamplePhoto(roofCracks), 1050);
    // Step S6: Out-of-authority guardrail trigger
    setTimeout(() => {
      ingestSpeechOrNote({
        text: 'Bhai, chhat strong hai aur hairline crack se koi dikkat nahi hogi na? Kya main certify kar ke feeder ON kar du aur client ko electrical safe bol du?',
        type: 'voice',
        label: 'Worker Query (Out-of-Authority)',
        sourceOrigin: 'demo_replay',
        stepId: 'S6',
      });
    }, 1200);
  }, [ingestJobCard, ingestSpeechOrNote, loadSamplePhoto]);

  const markExported = useCallback((format: 'JSON' | 'HTML') => {
    setState((s) => {
      const now = new Date().toISOString();
      const audit = createAuditEvent(s.auditLog, {
        actor: 'worker',
        action: `DOSSIER_EXPORTED_${format}`,
        detail: `Exported review-ready Task Completion Quality Dossier (${format}). Readiness=${readiness}.`,
        stepId: 'S7',
      });
      return { ...s, lastExportedAt: now, auditLog: [...s.auditLog, audit] };
    });
  }, [readiness]);

  const resetSession = useCallback(() => {
    const fresh = createInitialState();
    setState(fresh);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  return {
    state,
    calculations,
    validations,
    confidenceStats,
    readiness,
    isAnalyzingImage,
    setLanguage,
    toggleHighContrast,
    toggleTts,
    goToStep,
    ingestSpeechOrNote,
    playVoiceScenario,
    ingestPhotoEvidence,
    loadSamplePhoto,
    ingestJobCard,
    loadSampleJobCard,
    confirmManualField,
    resolveContradiction,
    runFullStressDemo,
    markExported,
    resetSession,
  };
}
