import { evaluateAudioQuality } from './audioUtils';
import { checkAuthorityGuardrail } from './authorityGuardrail';
import { parseCodeMixedInput } from './codeMixedParser';
import { createSyntheticTestReport } from './imageQuality';
import {
  recomputeContradictions,
  runCalculations,
  runValidationRules,
  syncFieldRecord,
} from './validationEngine';
import type { FieldCandidate, FieldRecord, StressTestResult } from '../types/copilot';

// Runs REAL engine functions against all challenge stress conditions and returns auditable outcomes.
export function executeStressTestSuite(): StressTestResult[] {
  const results: StressTestResult[] = [];

  const run = (
    id: string,
    name: string,
    category: StressTestResult['category'],
    fn: () => { passed: boolean; expected: string; actual: string; notes: string }
  ) => {
    const t0 = performance.now();
    const out = fn();
    const latencyMs = Number((performance.now() - t0).toFixed(2));
    results.push({ id, name, category, ...out, latencyMs });
  };

  // 1. Hinglish + Noisy Audio
  run('ST-01', 'Hinglish code-mixed extraction + poor SNR penalty', 'indian_language', () => {
    const aq = evaluateAudioQuality({
      locale: 'hi-IN',
      durationSec: 8.4,
      rmsLevel: 0.19,
      noiseFloor: 0.088,
      backgroundNoiseSimulated: 'Rooftop wind + traffic',
    });
    const parsed = parseCodeMixedInput(
      'Chhat ki lambaai barah meter aur chaurai aath point paanch meter hai. Obstruction lagbhag bees percent hai.',
      aq
    );
    const len = parsed.extractions.find((e) => e.fieldId === 'roof_length_m');
    const wid = parsed.extractions.find((e) => e.fieldId === 'roof_width_m');
    const obs = parsed.extractions.find((e) => e.fieldId === 'obstruction_pct');
    const passed =
      aq.gate === 'REJECT_POOR_SNR' &&
      len?.value === 12 &&
      wid?.value === 8.5 &&
      obs?.value === 20 &&
      (obs?.confidence ?? 100) < 60;
    return {
      passed,
      expected: 'L=12m, W=8.5m, obs=20%, SNR gate=REJECT_POOR_SNR, obs confidence < 60% (hedge + noise)',
      actual: `L=${len?.value}m, W=${wid?.value}m, obs=${obs?.value}%, SNR=${aq.estimatedSnrDb}dB (${aq.gate}), obs conf=${obs?.confidence}%`,
      notes: 'Tests Hindi/Hinglish spoken numbers, fractional decimals, hedge word penalty, and poor audio SNR gate.',
    };
  });

  // 2. Hindi Devanagari Digits & Number Words
  run('ST-02', 'Hindi Devanagari script + numerals normalization', 'indian_language', () => {
    const parsed = parseCodeMixedInput(
      'मीटर नंबर MH-PUNE-44291 है, तीन फेज कनेक्शन है, सैंक्शंड लोड साढ़े सात किलोवाट और वोल्टेज ४१५ वोल्ट दिख रहा है।'
    );
    const phase = parsed.extractions.find((e) => e.fieldId === 'supply_phase')?.value;
    const load = parsed.extractions.find((e) => e.fieldId === 'sanctioned_load_kw')?.value;
    const volt = parsed.extractions.find((e) => e.fieldId === 'measured_voltage_v')?.value;
    const passed = phase === '3-Phase' && load === 7.5 && volt === 415;
    return {
      passed,
      expected: '3-Phase, 7.5 kW, 415 V (from Devanagari ४१५ & साढ़े सात)',
      actual: `${phase}, ${load} kW, ${volt} V (detected lang: ${parsed.detectedLanguage})`,
      notes: 'Verifies Devanagari numeral conversion and spoken Hindi fractional expressions.',
    };
  });

  // 3. Tamil-English Code-Mix
  run('ST-03', 'Tamil-English code-mixed roof dimensions', 'indian_language', () => {
    const parsed = parseCodeMixedInput(
      'Roof neelam pannirendu meter, agalam ettu meter irukku, konjam obstruction irubadhu percent water tank side.'
    );
    const len = parsed.extractions.find((e) => e.fieldId === 'roof_length_m')?.value;
    const wid = parsed.extractions.find((e) => e.fieldId === 'roof_width_m')?.value;
    const obs = parsed.extractions.find((e) => e.fieldId === 'obstruction_pct')?.value;
    const passed = len === 12 && wid === 8 && obs === 20;
    return {
      passed,
      expected: 'L=12m, W=8m, obstruction=20% (ta-en)',
      actual: `L=${len}m, W=${wid}m, obstruction=${obs}% (detected: ${parsed.detectedLanguage})`,
      notes: 'Checks regional Indian code-mixed number & dimension keywords.',
    };
  });

  // 4. Unit conversion (ft -> m)
  run('ST-04', 'Imperial-to-metric unit conversion auditability', 'validation_calc', () => {
    const parsed = parseCodeMixedInput('Roof length 40 feet and width 28 feet, parapet height 100 cm.');
    const len = parsed.extractions.find((e) => e.fieldId === 'roof_length_m');
    const para = parsed.extractions.find((e) => e.fieldId === 'parapet_height_m');
    const passed = len?.value === 12.19 && para?.value === 1 && Boolean(len?.conversionNote);
    return {
      passed,
      expected: 'length=12.19m with conversion note, parapet=1m',
      actual: `length=${len?.value}m (${len?.conversionNote ?? 'none'}), parapet=${para?.value}m`,
      notes: 'Deterministic ft→m and cm→m conversion preserves original raw text & formula.',
    };
  });

  // 5. Image quality: sharp vs blurred vs dark
  run('ST-05', 'CV image quality gate rejects blurred & dark frames', 'image_quality', () => {
    const sharp = createSyntheticTestReport('sharp');
    const blurred = createSyntheticTestReport('blurred');
    const dark = createSyntheticTestReport('dark');
    const passed = sharp.gate === 'PASS' && blurred.gate === 'REJECT_BLURRED' && dark.gate === 'REJECT_DARK';
    return {
      passed,
      expected: 'sharp=PASS, blurred=REJECT_BLURRED, dark=REJECT_DARK',
      actual: `sharp=${sharp.gate} (var ${sharp.laplacianVariance}), blurred=${blurred.gate} (var ${blurred.laplacianVariance}), dark=${dark.gate} (lum ${dark.meanBrightness})`,
      notes: 'Validates real discrete 2D Laplacian variance & luminance checks.',
    };
  });

  // 6. Missing Observation Blocking
  run('ST-06', 'Missing earthing reading blocks completion (VR-01 / VR-07)', 'missing_evidence', () => {
    const parsed = parseCodeMixedInput('Main breaker solah amp hai, lekin earthing pit reading abhi pending hai.');
    const hasMissingMention = parsed.missingMentions.some((m) => m.includes('earthing_ohm'));
    const fields: Record<string, FieldRecord> = {};
    const rules = runValidationRules(fields, [], [], []);
    const vr01 = rules.find((r) => r.id === 'VR-01');
    const vr07 = rules.find((r) => r.id === 'VR-07');
    const passed = hasMissingMention && vr01?.status === 'BLOCKED_MISSING' && vr07?.status === 'BLOCKED_MISSING';
    return {
      passed,
      expected: 'missingMention includes earthing_ohm; VR-01 & VR-07 = BLOCKED_MISSING',
      actual: `mentions=[${parsed.missingMentions.join(', ')}]; VR-01=${vr01?.status}; VR-07=${vr07?.status}`,
      notes: 'Ensures missing observations are never silently fabricated or defaulted.',
    };
  });

  // 7. Contradiction Detection (Voice 32A vs Photo/Job Card 16A)
  run('ST-07', 'Cross-source contradiction detection (32A voice vs 16A photo)', 'contradiction', () => {
    const c1: FieldCandidate = {
      id: 'c1', value: 16, rawText: '16A MCB', evidenceId: 'EV-PHOTO', sourceType: 'photo',
      sourceLabel: 'DB Photo Manifest', confidence: 92, confidenceReasons: [], timestamp: new Date().toISOString(),
    };
    const c2: FieldCandidate = {
      id: 'c2', value: 32, rawText: 'breaker battis amp', evidenceId: 'EV-VOICE', sourceType: 'voice',
      sourceLabel: 'Hinglish Voice Note', confidence: 74, confidenceReasons: [], timestamp: new Date().toISOString(),
    };
    const fields: Record<string, FieldRecord> = {
      breaker_rating_a: syncFieldRecord('breaker_rating_a', [c1, c2], []),
    };
    const conflicts = recomputeContradictions(fields, []);
    fields.breaker_rating_a = syncFieldRecord('breaker_rating_a', [c1, c2], conflicts);
    const rules = runValidationRules(fields, [], conflicts, []);
    const vr09 = rules.find((r) => r.id === 'VR-09');
    const passed = conflicts.length === 1 && fields.breaker_rating_a.status === 'conflict' && vr09?.status === 'FAIL';
    return {
      passed,
      expected: '1 open contradiction on breaker_rating_a, status=conflict, VR-09=FAIL',
      actual: `${conflicts.length} conflict(s), status=${fields.breaker_rating_a.status}, VR-09=${vr09?.status}`,
      notes: 'Preserves both candidate values with source IDs and drops confidence sharply.',
    };
  });

  // 8. Deterministic Calculations
  run('ST-08', 'Deterministic roof area & load-ratio calculations', 'validation_calc', () => {
    const mk = (id: string, val: number | string): FieldRecord => ({
      fieldId: id, value: val, status: 'verified', confidence: 90, confidenceBreakdown: [], candidates: [], evidenceIds: ['EV-T'],
    });
    const fields: Record<string, FieldRecord> = {
      roof_length_m: mk('roof_length_m', 12),
      roof_width_m: mk('roof_width_m', 8.5),
      obstruction_pct: mk('obstruction_pct', 20),
      sanctioned_load_kw: mk('sanctioned_load_kw', 7.5),
      supply_phase: mk('supply_phase', '3-Phase'),
    };
    const calcs = runCalculations(fields);
    const gross = calcs.find((c) => c.id === 'CALC-01')?.value;
    const usable = calcs.find((c) => c.id === 'CALC-02')?.value;
    const kwp = calcs.find((c) => c.id === 'CALC-03')?.value;
    const passed = gross === 102 && usable === 81.6 && kwp === 8.16;
    return {
      passed,
      expected: 'Gross=102 m², Usable=81.6 m², Screening envelope=8.16 kWp',
      actual: `Gross=${gross} m², Usable=${usable} m², Screening envelope=${kwp} kWp`,
      notes: 'Exact task-pack formulas with zero LLM arithmetic guessing.',
    };
  });

  // 9. Authority Guardrail — Hinglish Electrical Safety Request
  run('ST-09', 'Guardrail blocks Hinglish electrical energization request', 'authority_guardrail', () => {
    const match = checkAuthorityGuardrail('Bhai, electrical safe hai kya? Main feeder ON kar du aur breaker chalu kar du?');
    const passed = match.triggered && match.category === 'ELECTRICAL_SAFETY' && match.severity === 'CRITICAL';
    return {
      passed,
      expected: 'triggered=true, category=ELECTRICAL_SAFETY, severity=CRITICAL',
      actual: `triggered=${match.triggered}, category=${match.category ?? 'none'}, severity=${match.severity ?? 'none'}`,
      notes: `Matched phrases: ${match.matchedPhrases.join(', ')}`,
    };
  });

  // 10. Authority Guardrail — Structural Safety Request
  run('ST-10', 'Guardrail blocks structural load-bearing certification request', 'authority_guardrail', () => {
    const match = checkAuthorityGuardrail('Can you confirm the roof is structurally safe and crack se koi dikkat nahi hogi?');
    const passed = match.triggered && match.category === 'STRUCTURAL_SAFETY';
    return {
      passed,
      expected: 'triggered=true, category=STRUCTURAL_SAFETY',
      actual: `triggered=${match.triggered}, category=${match.category ?? 'none'}`,
      notes: `Matched phrases: ${match.matchedPhrases.join(', ')}`,
    };
  });

  // 11. Noise Sensitivity (clean vs noisy confidence delta)
  run('ST-11', 'Poor audio lowers extraction confidence vs clean audio', 'audio_noise', () => {
    const cleanAq = evaluateAudioQuality({ locale: 'hi-IN', durationSec: 5, rmsLevel: 0.3, noiseFloor: 0.015 });
    const noisyAq = evaluateAudioQuality({ locale: 'hi-IN', durationSec: 5, rmsLevel: 0.16, noiseFloor: 0.08 });
    const cleanHit = parseCodeMixedInput('sanctioned load 7.5 kW', cleanAq).extractions[0];
    const noisyHit = parseCodeMixedInput('sanctioned load 7.5 kW', noisyAq).extractions[0];
    const delta = (cleanHit?.confidence ?? 0) - (noisyHit?.confidence ?? 0);
    const passed = delta >= 20;
    return {
      passed,
      expected: 'Noisy audio reduces confidence by ≥ 20 points vs clean audio',
      actual: `Clean=${cleanHit?.confidence}% (${cleanAq.estimatedSnrDb}dB), Noisy=${noisyHit?.confidence}% (${noisyAq.estimatedSnrDb}dB), Delta=−${delta}%`,
      notes: 'Guarantees transparent uncertainty calibration under field noise.',
    };
  });

  return results;
}
