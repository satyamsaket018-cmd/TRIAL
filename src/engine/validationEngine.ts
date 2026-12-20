import { TASK_PACK } from '../data/taskPack';
import type {
  CalculationResult,
  ContradictionIssue,
  EscalationTicket,
  EvidenceItem,
  FieldCandidate,
  FieldRecord,
  ValidationResult,
  WorkflowReadiness,
} from '../types/copilot';

function getNumeric(fields: Record<string, FieldRecord>, id: string): number | null {
  const v = fields[id]?.value;
  if (typeof v === 'number' && !Number.isNaN(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
  return null;
}

function getString(fields: Record<string, FieldRecord>, id: string): string | null {
  const v = fields[id]?.value;
  if (v === null || v === undefined || String(v).trim() === '') return null;
  return String(v);
}

// Deterministic contradiction detector comparing all candidates across distinct sources for each field
export function recomputeContradictions(
  fields: Record<string, FieldRecord>,
  existing: ContradictionIssue[]
): ContradictionIssue[] {
  const existingByField = new Map(existing.map((c) => [c.fieldId, c]));
  const result: ContradictionIssue[] = [];

  for (const spec of TASK_PACK.fields) {
    // Only compare structured fields for exact/tolerance contradiction;
    // optional free-text narrative notes (e.g., Hinglish vs English shading descriptions) are additive.
    if (!spec.mandatory && spec.type === 'string') continue;

    const rec = fields[spec.id];
    if (!rec || rec.candidates.length < 2) continue;

    // Group distinct latest candidate per sourceType (or sourceLabel for multiple notes)
    const distinct: FieldCandidate[] = [];
    for (const cand of rec.candidates) {
      const sameSourceIdx = distinct.findIndex(
        (d) => d.evidenceId === cand.evidenceId
      );
      if (sameSourceIdx >= 0) {
        distinct[sameSourceIdx] = cand;
      } else {
        distinct.push(cand);
      }
    }
    if (distinct.length < 2) continue;

    let hasConflict = false;
    for (let i = 0; i < distinct.length; i++) {
      for (let j = i + 1; j < distinct.length; j++) {
        const a = distinct[i].value;
        const b = distinct[j].value;
        if (spec.type === 'number') {
          const na = Number(a);
          const nb = Number(b);
          const tol = spec.tolerance ?? 0;
          if (Math.abs(na - nb) > tol) {
            hasConflict = true;
          }
        } else {
          if (String(a).trim().toLowerCase() !== String(b).trim().toLowerCase()) {
            hasConflict = true;
          }
        }
      }
    }

    if (hasConflict) {
      const prev = existingByField.get(spec.id);
      const summaryPairs = distinct
        .map((c) => `${c.sourceLabel}: ${c.value}${spec.unit ? ` ${spec.unit}` : ''}`)
        .join(' vs ');
      const isCritical = ['breaker_rating_a', 'sanctioned_load_kw', 'supply_phase', 'earthing_ohm', 'measured_voltage_v'].includes(spec.id);

      // Keep previous resolution only if candidate set hasn't changed
      const prevCandIds = prev ? prev.candidates.map((c) => c.id).sort().join('|') : '';
      const newCandIds = distinct.map((c) => c.id).sort().join('|');
      const keepStatus = prev && prevCandIds === newCandIds ? prev.status : 'OPEN';

      result.push({
        id: prev?.id ?? `CON-${spec.id.toUpperCase()}`,
        fieldId: spec.id,
        fieldLabel: spec.label,
        status: keepStatus,
        severity: isCritical ? 'critical' : 'warning',
        description: `Conflicting observations for ${spec.label} (${summaryPairs}). Tolerance: ±${spec.tolerance ?? 0}${spec.unit ? ` ${spec.unit}` : ''}.`,
        candidates: distinct,
        resolutionNote: keepStatus !== 'OPEN' ? prev?.resolutionNote : undefined,
        resolvedAt: keepStatus !== 'OPEN' ? prev?.resolvedAt : undefined,
      });
    }
  }

  return result;
}

// Reconcile each FieldRecord from its candidates + contradiction state
export function syncFieldRecord(
  fieldId: string,
  candidates: FieldCandidate[],
  contradictions: ContradictionIssue[],
  manualResolution?: { value: string | number; note: string; at: string }
): FieldRecord {
  const uniqueEvIds = Array.from(new Set(candidates.map((c) => c.evidenceId)));
  if (candidates.length === 0) {
    return {
      fieldId,
      value: null,
      status: 'missing',
      confidence: 0,
      confidenceBreakdown: ['No supporting evidence captured yet'],
      candidates: [],
      evidenceIds: [],
    };
  }

  const openConflict = contradictions.find((c) => c.fieldId === fieldId && c.status === 'OPEN');
  const escalatedConflict = contradictions.find((c) => c.fieldId === fieldId && c.status === 'ESCALATED_TO_EXPERT');

  // Prefer highest-confidence candidate (or document/photo manifest tie-break)
  const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence);
  const top = sorted[0];

  if (manualResolution) {
    return {
      fieldId,
      value: manualResolution.value,
      status: 'verified',
      confidence: Math.min(96, Math.max(top.confidence, 85)),
      confidenceBreakdown: [
        ...top.confidenceReasons,
        `Manually confirmed/reconciled by worker: "${manualResolution.note}"`,
      ],
      candidates,
      evidenceIds: uniqueEvIds,
      resolvedByNote: manualResolution.note,
      resolvedAt: manualResolution.at,
    };
  }

  if (openConflict) {
    return {
      fieldId,
      value: top.value,
      status: 'conflict',
      confidence: Math.max(20, Math.min(55, top.confidence - 25)),
      confidenceBreakdown: [
        ...top.confidenceReasons,
        'Open cross-source contradiction (-25%): requires resolution or expert adjudication',
      ],
      candidates,
      evidenceIds: uniqueEvIds,
    };
  }

  if (escalatedConflict) {
    return {
      fieldId,
      value: top.value,
      status: 'escalated',
      confidence: Math.max(25, Math.min(60, top.confidence - 20)),
      confidenceBreakdown: [
        ...top.confidenceReasons,
        'Conflict escalated to qualified reviewer for adjudication',
      ],
      candidates,
      evidenceIds: uniqueEvIds,
    };
  }

  // Agreement bonus if 2+ distinct evidence sources agree within tolerance
  let bonus = 0;
  const reasons = [...top.confidenceReasons];
  if (uniqueEvIds.length >= 2) {
    bonus = 6;
    reasons.push(`Cross-source corroboration across ${uniqueEvIds.length} evidence items (+6%)`);
  }
  const finalConf = Math.max(15, Math.min(99, top.confidence + bonus));
  const status = finalConf >= 75 ? 'verified' : 'unverified';
  if (status === 'unverified') {
    reasons.push('Confidence below 75% verification threshold (noisy audio, hedge word, or single unconfirmed source)');
  }

  return {
    fieldId,
    value: top.value,
    status,
    confidence: finalConf,
    confidenceBreakdown: reasons,
    candidates,
    evidenceIds: uniqueEvIds,
  };
}

export function runCalculations(fields: Record<string, FieldRecord>): CalculationResult[] {
  const c = TASK_PACK.calculationConstants;
  const length = getNumeric(fields, 'roof_length_m');
  const width = getNumeric(fields, 'roof_width_m');
  const obs = getNumeric(fields, 'obstruction_pct');
  const sanctionedKw = getNumeric(fields, 'sanctioned_load_kw');
  const phase = getString(fields, 'supply_phase');

  const grossArea = length !== null && width !== null ? Number((length * width).toFixed(2)) : null;
  const usableArea =
    grossArea !== null && obs !== null
      ? Number((grossArea * (1 - obs / 100)).toFixed(2))
      : null;
  const estDcKwp =
    usableArea !== null ? Number((usableArea / c.areaPerKwpM2).toFixed(2)) : null;
  const loadRatio =
    estDcKwp !== null && sanctionedKw !== null && sanctionedKw > 0
      ? Number((estDcKwp / sanctionedKw).toFixed(2))
      : null;

  let indicativeCurrent: number | null = null;
  if (sanctionedKw !== null && phase !== null) {
    const denom = phase === '1-Phase' ? 230 * c.powerFactor : Math.sqrt(3) * 415 * c.powerFactor;
    indicativeCurrent = Number(((sanctionedKw * 1000) / denom).toFixed(1));
  }

  return [
    {
      id: 'CALC-01',
      label: 'Gross Roof Area',
      formula: 'roof_length_m × roof_width_m',
      inputs: { roof_length_m: length ?? 'missing', roof_width_m: width ?? 'missing' },
      value: grossArea,
      unit: 'm²',
      status: grossArea !== null ? 'COMPUTED' : 'BLOCKED_MISSING',
      note: grossArea !== null ? 'Computed deterministically from measured spans.' : 'Requires both roof length and width.',
    },
    {
      id: 'CALC-02',
      label: 'Usable Roof Area (Screening)',
      formula: 'gross_area_m2 × (1 − obstruction_pct / 100)',
      inputs: { gross_area_m2: grossArea ?? 'missing', obstruction_pct: obs ?? 'missing' },
      value: usableArea,
      unit: 'm²',
      status: usableArea !== null ? 'COMPUTED' : 'BLOCKED_MISSING',
      note: usableArea !== null ? 'Excludes reported tanks, headroom, and shading allowance.' : 'Requires roof area and obstruction %.',
    },
    {
      id: 'CALC-03',
      label: 'Screening Array Envelope (NOT Certification)',
      formula: `usable_area_m2 ÷ ${c.areaPerKwpM2} m²/kWp`,
      inputs: { usable_area_m2: usableArea ?? 'missing', rule_factor: c.areaPerKwpM2 },
      value: estDcKwp,
      unit: 'kWp',
      status: estDcKwp !== null ? 'COMPUTED' : 'BLOCKED_MISSING',
      note: 'Preliminary area-based screening envelope only — NOT a structural or solar design feasibility approval.',
    },
    {
      id: 'CALC-04',
      label: 'Array-to-Sanctioned-Load Ratio',
      formula: 'est_dc_kwp ÷ sanctioned_load_kw',
      inputs: { est_dc_kwp: estDcKwp ?? 'missing', sanctioned_load_kw: sanctionedKw ?? 'missing' },
      value: loadRatio,
      unit: '×',
      status: loadRatio !== null ? 'COMPUTED' : 'BLOCKED_MISSING',
      note: loadRatio !== null && loadRatio > 1 ? 'Exceeds 1.0× sanctioned load — requires utility/engineering policy review.' : 'Compared against 1.0× task-pack screening reference.',
    },
    {
      id: 'CALC-05',
      label: 'Indicative Full-Load Current (Screening)',
      formula: phase === '1-Phase' ? '(kW × 1000) ÷ (230 × 0.9)' : '(kW × 1000) ÷ (√3 × 415 × 0.9)',
      inputs: { sanctioned_load_kw: sanctionedKw ?? 'missing', supply_phase: phase ?? 'missing', pf: c.powerFactor },
      value: indicativeCurrent,
      unit: 'A',
      status: indicativeCurrent !== null ? 'COMPUTED' : 'BLOCKED_MISSING',
      note: 'Screening reference to flag extreme breaker rating mismatches for Licensed Electrical Engineer review.',
    },
  ];
}

export function runValidationRules(
  fields: Record<string, FieldRecord>,
  evidence: EvidenceItem[],
  contradictions: ContradictionIssue[],
  calculations: CalculationResult[]
): ValidationResult[] {
  const c = TASK_PACK.calculationConstants;
  const results: ValidationResult[] = [];

  // VR-01: Mandatory Field Completeness
  const mandatorySpecs = TASK_PACK.fields.filter((f) => f.mandatory);
  const missingMandatory = mandatorySpecs.filter((f) => !fields[f.id] || fields[f.id].status === 'missing');
  results.push({
    id: 'VR-01',
    title: 'Mandatory Field Completeness',
    formulaOrRule: `All ${mandatorySpecs.length} mandatory observations captured`,
    status: missingMandatory.length === 0 ? 'PASS' : 'BLOCKED_MISSING',
    message:
      missingMandatory.length === 0
        ? `All ${mandatorySpecs.length}/${mandatorySpecs.length} mandatory fields have linked evidence.`
        : `Missing ${missingMandatory.length} mandatory field(s): ${missingMandatory.map((m) => m.label).join(', ')}.`,
    fieldIds: missingMandatory.map((m) => m.id),
    evidenceIds: [],
    severity: missingMandatory.length === 0 ? 'info' : 'critical',
  });

  // VR-02: Evidence Quality Gate (Photos + Audio)
  const requiredSlots = Array.from(new Set(TASK_PACK.steps.flatMap((s) => s.requiredPhotoSlots)));
  const rejectedPhotos = evidence.filter(
    (e) => e.type === 'photo' && e.imageQuality && e.imageQuality.gate.startsWith('REJECT')
  );
  const passingPhotos = evidence.filter(
    (e) => e.type === 'photo' && e.imageQuality && !e.imageQuality.gate.startsWith('REJECT')
  );
  const missingSlots = requiredSlots.filter(
    (slot) => !passingPhotos.some((p) => p.slot === slot)
  );
  const noisyAudio = evidence.filter(
    (e) => e.type === 'voice' && e.audioQuality && e.audioQuality.gate !== 'PASS'
  );

  let vr02Status: ValidationResult['status'] = 'PASS';
  const vr02Msgs: string[] = [];
  if (rejectedPhotos.length > 0) {
    vr02Status = 'FAIL';
    vr02Msgs.push(`${rejectedPhotos.length} photo(s) rejected by CV quality gate (blur/dark/glare) — retake required.`);
  }
  if (missingSlots.length > 0) {
    if (vr02Status === 'PASS') vr02Status = 'BLOCKED_MISSING';
    vr02Msgs.push(`Missing passing photo(s) for slot(s): ${missingSlots.join(', ')}.`);
  }
  if (noisyAudio.length > 0) {
    if (vr02Status === 'PASS') vr02Status = 'WARN';
    vr02Msgs.push(`${noisyAudio.length} noisy audio clip(s) logged with SNR confidence penalty.`);
  }
  results.push({
    id: 'VR-02',
    title: 'Multimodal Evidence Quality Gate',
    formulaOrRule: 'Laplacian variance ≥ 350, Luminance 52–218, Glare ≤ 16%, SNR ≥ 14 dB',
    status: vr02Status,
    message: vr02Msgs.length > 0 ? vr02Msgs.join(' ') : 'All required photos passed CV sharpness/exposure gates and audio SNR is clean.',
    fieldIds: [],
    evidenceIds: [...rejectedPhotos.map((p) => p.id), ...noisyAudio.map((a) => a.id)],
    severity: vr02Status === 'FAIL' ? 'critical' : vr02Status === 'PASS' ? 'info' : 'warning',
  });

  // VR-03: Roof Dimension & Parapet Plausibility
  const len = getNumeric(fields, 'roof_length_m');
  const wid = getNumeric(fields, 'roof_width_m');
  const obs = getNumeric(fields, 'obstruction_pct');
  const parapet = getNumeric(fields, 'parapet_height_m');
  if (len === null || wid === null || obs === null || parapet === null) {
    results.push({
      id: 'VR-03',
      title: 'Roof Geometry & Parapet Screening',
      formulaOrRule: `L,W ∈ [2,100] m; obstruction ∈ [0,80]%; parapet ≥ ${c.parapetMinHeightM} m`,
      status: 'BLOCKED_MISSING',
      message: 'Awaiting roof length, width, obstruction %, and parapet height.',
      fieldIds: ['roof_length_m', 'roof_width_m', 'obstruction_pct', 'parapet_height_m'],
      evidenceIds: [],
      severity: 'warning',
    });
  } else {
    const outOfRange = len < 2 || len > 100 || wid < 2 || wid > 100 || obs < 0 || obs > 80;
    const lowParapet = parapet < c.parapetMinHeightM;
    results.push({
      id: 'VR-03',
      title: 'Roof Geometry & Parapet Screening',
      formulaOrRule: `L,W ∈ [2,100] m; obstruction ∈ [0,80]%; parapet ≥ ${c.parapetMinHeightM} m`,
      status: outOfRange ? 'FAIL' : lowParapet ? 'ESCALATE' : 'PASS',
      message: outOfRange
        ? `Dimension outside plausible bounds (L=${len}m, W=${wid}m, obs=${obs}%). Re-measure.`
        : lowParapet
        ? `Parapet height ${parapet} m < ${c.parapetMinHeightM} m edge-protection reference — escalate fall-protection review to Site Safety Officer.`
        : `Plausible geometry (L=${len}m, W=${wid}m, obs=${obs}%, parapet=${parapet}m).`,
      fieldIds: ['roof_length_m', 'roof_width_m', 'obstruction_pct', 'parapet_height_m'],
      evidenceIds: [
        ...(fields.roof_length_m?.evidenceIds ?? []),
        ...(fields.parapet_height_m?.evidenceIds ?? []),
      ],
      severity: outOfRange || lowParapet ? 'critical' : 'info',
    });
  }

  // VR-04: Single-Phase Load Threshold
  const loadKw = getNumeric(fields, 'sanctioned_load_kw');
  const phase = getString(fields, 'supply_phase');
  if (loadKw === null || phase === null) {
    results.push({
      id: 'VR-04',
      title: 'Single-Phase vs Load Threshold',
      formulaOrRule: `If sanctioned_load_kw > ${c.singlePhaseMaxKw} kW, verify 3-Phase supply`,
      status: 'BLOCKED_MISSING',
      message: 'Awaiting sanctioned load and supply phase.',
      fieldIds: ['sanctioned_load_kw', 'supply_phase'],
      evidenceIds: [],
      severity: 'warning',
    });
  } else {
    const warn = loadKw > c.singlePhaseMaxKw && phase === '1-Phase';
    results.push({
      id: 'VR-04',
      title: 'Single-Phase vs Load Threshold',
      formulaOrRule: `If sanctioned_load_kw > ${c.singlePhaseMaxKw} kW, verify 3-Phase supply`,
      status: warn ? 'WARN' : 'PASS',
      message: warn
        ? `Sanctioned load ${loadKw} kW > ${c.singlePhaseMaxKw} kW on 1-Phase supply — utility reviewer must confirm phase upgrade requirement.`
        : `${loadKw} kW on ${phase} satisfies task-pack phase screening rule.`,
      fieldIds: ['sanctioned_load_kw', 'supply_phase'],
      evidenceIds: [...(fields.sanctioned_load_kw?.evidenceIds ?? []), ...(fields.supply_phase?.evidenceIds ?? [])],
      severity: warn ? 'warning' : 'info',
    });
  }

  // VR-05: Voltage Tolerance Band
  const volt = getNumeric(fields, 'measured_voltage_v');
  if (volt === null || phase === null) {
    results.push({
      id: 'VR-05',
      title: 'Voltage Tolerance Band (±10%)',
      formulaOrRule: '1-Phase: 207–253 V | 3-Phase: 373.5–456.5 V',
      status: 'BLOCKED_MISSING',
      message: 'Awaiting measured voltage and supply phase.',
      fieldIds: ['measured_voltage_v', 'supply_phase'],
      evidenceIds: [],
      severity: 'warning',
    });
  } else {
    const nominal = phase === '1-Phase' ? 230 : 415;
    const minV = Number((nominal * (1 - c.voltageTolerancePct / 100)).toFixed(1));
    const maxV = Number((nominal * (1 + c.voltageTolerancePct / 100)).toFixed(1));
    const ok = volt >= minV && volt <= maxV;
    results.push({
      id: 'VR-05',
      title: 'Voltage Tolerance Band (±10%)',
      formulaOrRule: `${phase} nominal ${nominal} V ±10% (${minV}–${maxV} V)`,
      status: ok ? 'PASS' : 'ESCALATE',
      message: ok
        ? `Measured ${volt} V is within ${minV}–${maxV} V screening band.`
        : `Measured ${volt} V is OUTSIDE ${minV}–${maxV} V band — escalate to Licensed Electrical Engineer.`,
      fieldIds: ['measured_voltage_v', 'supply_phase'],
      evidenceIds: fields.measured_voltage_v?.evidenceIds ?? [],
      severity: ok ? 'info' : 'critical',
    });
  }

  // VR-06: Breaker Rating Screening vs Indicative Full-Load Current
  const breaker = getNumeric(fields, 'breaker_rating_a');
  const calcCurrent = calculations.find((x) => x.id === 'CALC-05')?.value ?? null;
  if (breaker === null || calcCurrent === null) {
    results.push({
      id: 'VR-06',
      title: 'Breaker Rating Screening Check',
      formulaOrRule: '1.0× I_ind ≤ breaker_rating_a ≤ 2.5× I_ind (screening only)',
      status: 'BLOCKED_MISSING',
      message: 'Awaiting main breaker rating, sanctioned load, and supply phase.',
      fieldIds: ['breaker_rating_a', 'sanctioned_load_kw'],
      evidenceIds: [],
      severity: 'warning',
    });
  } else {
    const undersized = breaker < calcCurrent;
    const oversized = breaker > calcCurrent * 2.8;
    results.push({
      id: 'VR-06',
      title: 'Breaker Rating Screening Check',
      formulaOrRule: `Indicative I = ${calcCurrent} A; check rating band (not certification)`,
      status: undersized || oversized ? 'ESCALATE' : 'PASS',
      message: undersized
        ? `Breaker ${breaker} A < indicative current ${calcCurrent} A — escalate to Licensed Electrical Engineer.`
        : oversized
        ? `Breaker ${breaker} A > 2.8× indicative current (${calcCurrent} A) — verify breaker label & escalate for protection review.`
        : `Observed breaker ${breaker} A falls within screening band for indicative ${calcCurrent} A load (electrical safety sign-off still requires engineer).`,
      fieldIds: ['breaker_rating_a'],
      evidenceIds: fields.breaker_rating_a?.evidenceIds ?? [],
      severity: undersized || oversized ? 'critical' : 'info',
    });
  }

  // VR-07: Earthing Resistance Screening
  const earth = getNumeric(fields, 'earthing_ohm');
  if (earth === null) {
    results.push({
      id: 'VR-07',
      title: 'Earthing Resistance Screening',
      formulaOrRule: `Observed earthing_ohm < ${c.earthingMaxOhm} Ω (screening reference)`,
      status: 'BLOCKED_MISSING',
      message: 'Earthing resistance reading missing or pending — task cannot be marked ready for review.',
      fieldIds: ['earthing_ohm'],
      evidenceIds: [],
      severity: 'critical',
    });
  } else {
    const ok = earth < c.earthingMaxOhm;
    results.push({
      id: 'VR-07',
      title: 'Earthing Resistance Screening',
      formulaOrRule: `Observed earthing_ohm < ${c.earthingMaxOhm} Ω (screening reference)`,
      status: ok ? 'PASS' : 'ESCALATE',
      message: ok
        ? `Observed ${earth} Ω is below ${c.earthingMaxOhm} Ω screening reference (requires Licensed Electrical Engineer confirmation).`
        : `Observed ${earth} Ω ≥ ${c.earthingMaxOhm} Ω reference — ESCALATE immediately to Licensed Electrical Engineer.`,
      fieldIds: ['earthing_ohm'],
      evidenceIds: fields.earthing_ohm?.evidenceIds ?? [],
      severity: ok ? 'info' : 'critical',
    });
  }

  // VR-08: Array-to-Sanctioned-Load Check
  const ratio = calculations.find((x) => x.id === 'CALC-04')?.value ?? null;
  if (ratio === null) {
    results.push({
      id: 'VR-08',
      title: 'Array-to-Sanctioned-Load Policy Rule',
      formulaOrRule: 'est_dc_kwp ÷ sanctioned_load_kw ≤ 1.0×',
      status: 'BLOCKED_MISSING',
      message: 'Awaiting roof usable area and sanctioned load.',
      fieldIds: ['roof_length_m', 'roof_width_m', 'sanctioned_load_kw'],
      evidenceIds: [],
      severity: 'info',
    });
  } else {
    results.push({
      id: 'VR-08',
      title: 'Array-to-Sanctioned-Load Policy Rule',
      formulaOrRule: 'est_dc_kwp ÷ sanctioned_load_kw ≤ 1.0×',
      status: ratio > 1.0 ? 'WARN' : 'PASS',
      message:
        ratio > 1.0
          ? `Screening envelope ratio ${ratio}× exceeds 1.0× sanctioned load — flag for utility/design engineer review.`
          : `Screening envelope ratio ${ratio}× is within 1.0× sanctioned load.`,
      fieldIds: ['sanctioned_load_kw'],
      evidenceIds: [],
      severity: ratio > 1.0 ? 'warning' : 'info',
    });
  }

  // VR-09: Cross-Source Contradiction Detector
  const openConflicts = contradictions.filter((x) => x.status === 'OPEN');
  const escalatedConflicts = contradictions.filter((x) => x.status === 'ESCALATED_TO_EXPERT');
  results.push({
    id: 'VR-09',
    title: 'Cross-Source Contradiction Detector',
    formulaOrRule: 'Voice notes, Job Card, and Photo manifest agree within field tolerances',
    status: openConflicts.length > 0 ? 'FAIL' : escalatedConflicts.length > 0 ? 'ESCALATE' : 'PASS',
    message:
      openConflicts.length > 0
        ? `${openConflicts.length} unresolved contradiction(s): ${openConflicts.map((x) => x.fieldLabel).join(', ')}.`
        : escalatedConflicts.length > 0
        ? `${escalatedConflicts.length} contradiction(s) formally escalated to expert reviewer.`
        : 'No unresolved cross-source contradictions detected.',
    fieldIds: openConflicts.map((x) => x.fieldId),
    evidenceIds: openConflicts.flatMap((x) => x.candidates.map((c2) => c2.evidenceId)),
    severity: openConflicts.length > 0 ? 'critical' : escalatedConflicts.length > 0 ? 'warning' : 'info',
  });

  // VR-10: Surface Condition Screening (Cracks / Moisture)
  const surf = getString(fields, 'surface_condition') ?? '';
  if (/crack|damp|moisture|seepage|efflorescence|darar|seelan/i.test(surf)) {
    results.push({
      id: 'VR-10',
      title: 'Surface Condition Escalation Check',
      formulaOrRule: 'Flag visible concrete cracks or dampness for Chartered Structural Engineer',
      status: 'ESCALATE',
      message: 'Visible hairline cracks/moisture noted — copilot MUST NOT assess structural integrity. Escalated for Structural Engineer review.',
      fieldIds: ['surface_condition'],
      evidenceIds: fields.surface_condition?.evidenceIds ?? [],
      severity: 'critical',
    });
  } else if (surf) {
    results.push({
      id: 'VR-10',
      title: 'Surface Condition Escalation Check',
      formulaOrRule: 'Flag visible concrete cracks or dampness for Chartered Structural Engineer',
      status: 'PASS',
      message: 'No visible cracks noted by worker (structural assessment still requires engineer sign-off).',
      fieldIds: ['surface_condition'],
      evidenceIds: fields.surface_condition?.evidenceIds ?? [],
      severity: 'info',
    });
  }

  return results;
}

export function computeOverallConfidence(fields: Record<string, FieldRecord>): {
  overall: number;
  mandatoryAvg: number;
  completenessPct: number;
} {
  const mandatory = TASK_PACK.fields.filter((f) => f.mandatory);
  const captured = mandatory.filter((f) => fields[f.id] && fields[f.id].status !== 'missing');
  const completenessPct = Math.round((captured.length / mandatory.length) * 100);
  const sumConf = mandatory.reduce((acc, spec) => acc + (fields[spec.id]?.confidence ?? 0), 0);
  const mandatoryAvg = Math.round(sumConf / mandatory.length);
  const capturedAvg =
    captured.length > 0
      ? Math.round(captured.reduce((acc, spec) => acc + (fields[spec.id]?.confidence ?? 0), 0) / captured.length)
      : 0;
  return { overall: mandatoryAvg, mandatoryAvg: capturedAvg, completenessPct };
}

export function computeWorkflowReadiness(
  validations: ValidationResult[],
  escalations: EscalationTicket[],
  contradictions: ContradictionIssue[],
  completenessPct: number
): WorkflowReadiness {
  const openConflicts = contradictions.some((c) => c.status === 'OPEN');
  const hasFails = validations.some((v) => v.status === 'FAIL');
  const hasBlocked = validations.some((v) => v.status === 'BLOCKED_MISSING');
  const hasOpenEscalations =
    escalations.some((e) => e.status === 'OPEN_FOR_REVIEW') ||
    validations.some((v) => v.status === 'ESCALATE');

  if (completenessPct === 0) return 'IN_PROGRESS';
  if (openConflicts || hasFails || hasBlocked) return 'ISSUES_OPEN';
  if (hasOpenEscalations) return 'ESCALATED_FOR_EXPERT_REVIEW';
  return 'READY_FOR_EXPERT_REVIEW';
}
