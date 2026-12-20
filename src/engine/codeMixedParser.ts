import type { AudioQualityReport } from '../types/copilot';

// Deterministic Indian-language & code-mixed (Hinglish, Hindi Devanagari, Tamil-English, en-IN)
// field extraction engine with unit conversion, hedge detection, confidence penalties, and span tracking.

export interface ExtractedFieldHit {
  fieldId: string;
  value: string | number;
  rawText: string;
  confidence: number;
  confidenceReasons: string[];
  conversionNote?: string;
  span?: { start: number; end: number };
}

export interface ParseResult {
  normalizedText: string;
  glossEn: string;
  detectedLanguage: 'en-IN' | 'hi-IN' | 'hinglish' | 'ta-en' | 'mixed';
  extractions: ExtractedFieldHit[];
  hedgesFound: string[];
  missingMentions: string[];
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

// Map spoken Hindi/Hinglish/Tamil-English number words to numeric tokens
// Note: JS \b only treats ASCII [A-Za-z0-9_] as word chars, so Devanagari entries use explicit space/punct boundaries.
const NUMBER_WORD_MAP: [RegExp, string][] = [
  [/\b(?:saade|sade)\s+(?:saat|sat)\b/gi, '7.5'],
  [/साढ़े\s+सात/g, '7.5'],
  [/\b(?:saade|sade)\s+(?:aath|ath)\b/gi, '8.5'],
  [/साढ़े\s+आठ/g, '8.5'],
  [/\b(?:saade|sade)\s+das\b/gi, '10.5'],
  [/साढ़े\s+दस/g, '10.5'],
  [/\b(?:saade|sade)\s+(?:barah|bara)\b/gi, '12.5'],
  [/साढ़े\s+बारह/g, '12.5'],
  [/\b(?:saade|sade)\s+(?:paanch|panch)\b/gi, '5.5'],
  [/साढ़े\s+(?:पांच|पाँच)/g, '5.5'],
  [/\b(?:saade|sade)\s+(?:chhe|che)\b/gi, '6.5'],
  [/साढ़े\s+छह/g, '6.5'],
  [/\b(?:saade|sade)\s+nau\b/gi, '9.5'],
  [/साढ़े\s+नौ/g, '9.5'],
  [/\b(?:saade|sade)\s+(?:chaar|char)\b/gi, '4.5'],
  [/साढ़े\s+चार/g, '4.5'],
  [/\b(?:saade|sade)\s+teen\b/gi, '3.5'],
  [/साढ़े\s+तीन/g, '3.5'],
  [/\bdhai\b/gi, '2.5'],
  [/ढाई/g, '2.5'],
  [/\bdedh\b/gi, '1.5'],
  [/डेढ़/g, '1.5'],
  // Compound hundreds
  [/\b(?:char|chaar)\s*sau\s*pandrah\b/gi, '415'],
  [/\b(?:char|chaar)\s*sau\s*solah\b/gi, '416'],
  [/\b(?:char|chaar)\s*sau\s*bees\b/gi, '420'],
  [/\b(?:do|tho)\s*sau\s*tees\b/gi, '230'],
  [/\b(?:do|tho)\s*sau\s*battis\b/gi, '232'],
  [/\b(?:do|tho)\s*sau\s*chalis\b/gi, '240'],
  [/\b(?:do|tho)\s*sau\s*pachis\b/gi, '225'],
  // Decimals like "aath point paanch", "do dashamlav char"
  [/\b(?:point|dashamlav|dot)\b/gi, '.'],
  [/दशमलव/g, '.'],
  // Tens / teens (Latin with \b, Devanagari with whitespace/punct boundaries)
  [/\b(?:battis|battees)\b/gi, '32'],
  [/\b(?:chalis|chaalis)\b/gi, '40'],
  [/\b(?:pachis|pachees)\b/gi, '25'],
  [/\b(?:tees|tis)\b/gi, '30'],
  [/\b(?:bees|bis|irubadhu)\b/gi, '20'],
  [/\b(?:pandrah|pandra|padinaindu)\b/gi, '15'],
  [/\b(?:solah|sola)\b/gi, '16'],
  [/\bchaudah\b/gi, '14'],
  [/\bterah\b/gi, '13'],
  [/\b(?:barah|bara|pannirendu)\b/gi, '12'],
  [/\bgyarah\b/gi, '11'],
  [/\b(?:das|pathu)\b/gi, '10'],
  [/\b(?:nau|ombadhu)\b/gi, '9'],
  [/\b(?:aath|ath|ettu)\b/gi, '8'],
  [/\b(?:saat|sat|ezhu)\b/gi, '7'],
  [/\b(?:chhe|che|aaru)\b/gi, '6'],
  [/\b(?:paanch|panch|anju)\b/gi, '5'],
  [/\b(?:chaar|char|naalu)\b/gi, '4'],
  [/\b(?:teen|tin|moonu)\b/gi, '3'],
  [/\b(?:do|rendu)\b/gi, '2'],
  [/\b(?:ek|onnu)\b/gi, '1'],
  [/(^|[\s,;:])बत्तीस(?=$|[\s,.;:])/g, '$132'],
  [/(^|[\s,;:])चालीस(?=$|[\s,.;:])/g, '$140'],
  [/(^|[\s,;:])पच्चीस(?=$|[\s,.;:])/g, '$125'],
  [/(^|[\s,;:])तीस(?=$|[\s,.;:])/g, '$130'],
  [/(^|[\s,;:])बीस(?=$|[\s,.;:])/g, '$120'],
  [/(^|[\s,;:])पंद्रह(?=$|[\s,.;:])/g, '$115'],
  [/(^|[\s,;:])सोलह(?=$|[\s,.;:])/g, '$116'],
  [/(^|[\s,;:])चौदह(?=$|[\s,.;:])/g, '$114'],
  [/(^|[\s,;:])तेरह(?=$|[\s,.;:])/g, '$113'],
  [/(^|[\s,;:])बारह(?=$|[\s,.;:])/g, '$112'],
  [/(^|[\s,;:])ग्यारह(?=$|[\s,.;:])/g, '$111'],
  [/(^|[\s,;:])दस(?=$|[\s,.;:])/g, '$110'],
  [/(^|[\s,;:])नौ(?=$|[\s,.;:])/g, '$19'],
  [/(^|[\s,;:])आठ(?=$|[\s,.;:])/g, '$18'],
  [/(^|[\s,;:])सात(?=$|[\s,.;:])/g, '$17'],
  [/(^|[\s,;:])छह(?=$|[\s,.;:])/g, '$16'],
  [/(^|[\s,;:])(?:पांच|पाँच)(?=$|[\s,.;:])/g, '$15'],
  [/(^|[\s,;:])चार(?=$|[\s,.;:])/g, '$14'],
  [/(^|[\s,;:])तीन(?=$|[\s,.;:])/g, '$13'],
  [/(^|[\s,;:])दो(?=$|[\s,.;:])/g, '$12'],
  [/(^|[\s,;:])एक(?=$|[\s,.;:])/g, '$11'],
];

const HINGLISH_MARKERS = /\b(hai|hain|lagbhag|lambaai|lambai|chaurai|chaudai|chhat|bijli|meter|pe|kar|kya|abhi|nahi|shayad|approx|aaya|aa raha|dekh|kitna|raha|baki|baaki)\b/i;
const TAMIL_MARKERS = /\b(irukku|illa|konjam|neelam|agalam|rendu|moonu|naalu|anju|pathu|ezhu|ettu|pannirendu|irubadhu|enna|pannanum)\b/i;
const HEDGE_WORDS = /\b(lagbhag|approx(?:imately)?|around|about|maybe|shayad|roughly|estimate|guess|konjam|लगभग|शायद|अंदाजन)\b/gi;

export function detectLanguage(text: string): ParseResult['detectedLanguage'] {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const hasLatin = /[A-Za-z]/.test(text);
  const hasTamil = TAMIL_MARKERS.test(text);
  const hasHinglish = HINGLISH_MARKERS.test(text);

  if (hasDevanagari && hasLatin) return 'mixed';
  if (hasDevanagari) return 'hi-IN';
  if (hasTamil) return 'ta-en';
  if (hasHinglish) return 'hinglish';
  return 'en-IN';
}

export function normalizeCodeMixedText(raw: string): string {
  let s = raw.replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d);
  for (const [pattern, replacement] of NUMBER_WORD_MAP) {
    s = s.replace(pattern, replacement);
  }
  // Collapse spoken decimal spacing: "8 . 5" -> "8.5"
  s = s.replace(/(\d+)\s*\.\s*(\d+)/g, '$1.$2');
  return s;
}

function buildConfidence(
  base: number,
  audioQuality: AudioQualityReport | undefined,
  hedged: boolean,
  converted: boolean,
  lang: ParseResult['detectedLanguage']
): { confidence: number; reasons: string[] } {
  let score = base;
  const reasons: string[] = [`Base extraction confidence: ${base}%`];

  if (lang === 'hinglish' || lang === 'ta-en' || lang === 'mixed') {
    score -= 4;
    reasons.push(`Code-mixed speech normalization (-4%)`);
  }
  if (converted) {
    score -= 2;
    reasons.push(`Unit conversion applied (-2%)`);
  }
  if (hedged) {
    score -= 14;
    reasons.push(`Approximation/hedge word detected (-14%)`);
  }
  if (audioQuality) {
    if (audioQuality.gate === 'REJECT_POOR_SNR') {
      score -= 28;
      reasons.push(`Poor audio SNR ${audioQuality.estimatedSnrDb} dB (-28%)`);
    } else if (audioQuality.gate === 'WARN_NOISY_AUDIO') {
      score -= 14;
      reasons.push(`Noisy audio SNR ${audioQuality.estimatedSnrDb} dB (-14%)`);
    }
    if (audioQuality.clipped) {
      score -= 8;
      reasons.push(`Audio clipping (-8%)`);
    }
  }
  return { confidence: Math.max(15, Math.min(98, Math.round(score))), reasons };
}

function toMeters(value: number, unitRaw: string | undefined): { value: number; note?: string } {
  if (!unitRaw) return { value };
  const u = unitRaw.toLowerCase();
  if (u.startsWith('ft') || u.startsWith('feet') || u.startsWith('foot') || u === 'फीट' || u === 'फुट') {
    const converted = Number((value * 0.3048).toFixed(2));
    return { value: converted, note: `Converted ${value} ft × 0.3048 = ${converted} m` };
  }
  return { value };
}

export function parseCodeMixedInput(
  rawText: string,
  audioQuality?: AudioQualityReport
): ParseResult {
  const detectedLanguage = detectLanguage(rawText);
  const normalizedText = normalizeCodeMixedText(rawText);
  const hedgesFound = Array.from(new Set(rawText.match(HEDGE_WORDS) ?? []));
  const hedgedGlobal = hedgesFound.length > 0;
  const extractions: ExtractedFieldHit[] = [];
  const missingMentions: string[] = [];

  const pushHit = (
    fieldId: string,
    value: string | number,
    match: RegExpMatchArray,
    baseConf: number,
    conversionNote?: string,
    extraReason?: string
  ) => {
    // Check local window for hedge words around match
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const localWindow = rawText.slice(Math.max(0, start - 20), Math.min(rawText.length, end + 20));
    const localHedge = HEDGE_WORDS.test(localWindow) || hedgedGlobal;
    HEDGE_WORDS.lastIndex = 0;

    const { confidence, reasons } = buildConfidence(
      baseConf,
      audioQuality,
      localHedge,
      Boolean(conversionNote),
      detectedLanguage
    );
    if (extraReason) reasons.push(extraReason);
    extractions.push({
      fieldId,
      value,
      rawText: match[0].trim(),
      confidence,
      confidenceReasons: reasons,
      conversionNote,
      span: { start, end },
    });
  };

  // Site ID
  const siteMatch = normalizedText.match(/\b(SOL-PUN-\d{3,5}|SITE-[A-Z0-9-]{3,12}|MH-[A-Z]{2,5}-\d{3,6})\b/i);
  if (siteMatch) pushHit('site_id', siteMatch[1].toUpperCase(), siteMatch, 94);

  // Roof Length
  const lenMatch = normalizedText.match(
    /(?:length|lambaai|lambai|लंबाई|neelam)\s*(?:is|hai|:|=|almost|lagbhag|approx|around)?\s*(\d+(?:\.\d+)?)\s*(meters?|metres?|m|मी|मीटर|ft|feet|foot|फीट|फुट)?\b/i
  );
  if (lenMatch) {
    const conv = toMeters(parseFloat(lenMatch[1]), lenMatch[2]);
    pushHit('roof_length_m', conv.value, lenMatch, 90, conv.note);
  }

  // Roof Width
  const widMatch = normalizedText.match(
    /(?:width|chaurai|chaudai|चौड़ाई|breadth|agalam)\s*(?:is|hai|:|=|almost|lagbhag|approx|around)?\s*(\d+(?:\.\d+)?)\s*(meters?|metres?|m|मी|मीटर|ft|feet|foot|फीट|फुट)?\b/i
  );
  if (widMatch) {
    const conv = toMeters(parseFloat(widMatch[1]), widMatch[2]);
    pushHit('roof_width_m', conv.value, widMatch, 90, conv.note);
  }

  // Shorthand "12 by 8 meter" or "12 x 8 m"
  if (!lenMatch && !widMatch) {
    const pairMatch = normalizedText.match(
      /(\d+(?:\.\d+)?)\s*(?:x|by|×)\s*(\d+(?:\.\d+)?)\s*(meters?|metres?|m|ft|feet|foot|फीट|फुट|मीटर)/i
    );
    if (pairMatch) {
      const c1 = toMeters(parseFloat(pairMatch[1]), pairMatch[3]);
      const c2 = toMeters(parseFloat(pairMatch[2]), pairMatch[3]);
      pushHit('roof_length_m', c1.value, pairMatch, 86, c1.note, 'Parsed from L×W shorthand');
      pushHit('roof_width_m', c2.value, pairMatch, 86, c2.note, 'Parsed from L×W shorthand');
    }
  }

  // Obstruction %
  const obsMatch = normalizedText.match(
    /(?:obstruction|shade|shading|chhaya|shadow|tanki|blockage|बाधा|छाया)[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(%|percent|pratishat|प्रतिशत|pct)/i
  ) || normalizedText.match(/(\d+(?:\.\d+)?)\s*(%|percent|pratishat|प्रतिशत)\s*(?:obstruction|shade|shading|chhaya|tanki|area blocked)/i);
  if (obsMatch) {
    pushHit('obstruction_pct', parseFloat(obsMatch[1]), obsMatch, 86);
  }

  // Parapet Height
  const paraMatch = normalizedText.match(
    /(?:parapet|wall\s+height|boundary\s+wall|मुंडेर|पैरापेट)[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(meters?|metres?|m|cm|ft|feet|मीटर|फीट)?/i
  );
  if (paraMatch) {
    let val = parseFloat(paraMatch[1]);
    let note: string | undefined;
    const u = (paraMatch[2] || '').toLowerCase();
    if (u === 'cm') {
      val = Number((val / 100).toFixed(2));
      note = `Converted ${paraMatch[1]} cm ÷ 100 = ${val} m`;
    } else if (u.startsWith('ft') || u.startsWith('feet') || u === 'फीट') {
      const c = toMeters(val, u);
      val = c.value;
      note = c.note;
    }
    pushHit('parapet_height_m', val, paraMatch, 88, note);
  }

  // Meter Number
  const meterMatch = normalizedText.match(
    /(?:meter\s*(?:no|number|id|#)|मीटर\s*(?:नंबर|संख्या))[\s:=-]*([A-Z]{2}-[A-Z0-9-]+|\d{5,12})/i
  );
  if (meterMatch) {
    pushHit('meter_number', meterMatch[1].toUpperCase(), meterMatch, 90);
  }

  // Supply Phase
  const phase3Match = normalizedText.match(/\b(3[\s-]*(?:phase|ph)|three[\s-]*phase)\b|(3φ|3\s*फेज|तीन\s*फेज|त्रि-फेज)/i);
  const phase1Match = normalizedText.match(/\b(1[\s-]*(?:phase|ph)|single[\s-]*phase)\b|(1φ|1\s*फेज|सिंगल\s*फेज|एक\s*फेज)/i);
  if (phase3Match) {
    pushHit('supply_phase', '3-Phase', phase3Match, 92);
  } else if (phase1Match) {
    pushHit('supply_phase', '1-Phase', phase1Match, 92);
  }

  // Sanctioned Load (kW)
  const loadMatch = normalizedText.match(
    /(?:sanctioned\s+load|load|लोड़|लोड|सैंक्शंड\s+लोड)[^0-9]{0,18}(\d+(?:\.\d+)?)\s*(kw|kilowatt|किलोवाट|किलोवॉट)?/i
  ) || normalizedText.match(/(\d+(?:\.\d+)?)\s*(kw|kilowatt|किलोवाट)/i);
  if (loadMatch && (loadMatch[2] || /load|लोड/i.test(loadMatch[0]))) {
    pushHit('sanctioned_load_kw', parseFloat(loadMatch[1]), loadMatch, 90);
  }

  // Measured Voltage (V)
  const voltMatch = normalizedText.match(
    /(?:voltage|volt(?:s)?|meter\s+pe|supply|वोल्टेज)[^0-9]{0,18}(\d{3}(?:\.\d+)?)\s*(v|volts?|वोल्ट)?/i
  ) || normalizedText.match(/(\d{3}(?:\.\d+)?)\s*(v|volts?|वोल्ट)\b/i);
  if (voltMatch) {
    const v = parseFloat(voltMatch[1]);
    if (v >= 150 && v <= 550) {
      pushHit('measured_voltage_v', v, voltMatch, 90);
    }
  }

  // Breaker / MCB rating (A)
  const brkMatch = normalizedText.match(
    /(?:breaker|mcb|mccb|main\s+switch|ब्रेकर|एमसीबी)[^0-9]{0,18}(?:c)?(\d{1,3})\s*(a|amp|amps|ampere|एम्पियर|एम्प)?/i
  ) || normalizedText.match(/\b(?:c)?(\d{1,3})\s*(a|amps?|ampere|एम्पियर)\s*(?:mcb|breaker|switch)?\b/i);
  if (brkMatch && (brkMatch[2] || /breaker|mcb|mccb|ब्रेकर/i.test(brkMatch[0]))) {
    const amps = parseInt(brkMatch[1], 10);
    if (amps >= 6 && amps <= 400) {
      pushHit('breaker_rating_a', amps, brkMatch, 88);
    }
  }

  // Earthing Resistance (Ohm)
  const earthMissing = normalizedText.match(
    /(?:earthing|earth\s*pit|अर्थिंग)[^.]{0,28}\b(pending|missing|not\s+(?:measured|checked|available|done)|baaki|baki|nahi\s+(?:hua|kiya|mila)|meter\s+nahi|पेंडिंग|नहीं\s+मिला|बाकी)\b/i
  );
  if (earthMissing) {
    missingMentions.push('earthing_ohm (reported pending/unavailable by worker)');
  } else {
    const earthMatch = normalizedText.match(
      /(?:earthing|earth\s*(?:pit|resistance)|अर्थिंग)[^0-9]{0,20}(\d+(?:\.\d+)?)\s*(ohm|ohms|Ω|ओम)?/i
    ) || normalizedText.match(/(\d+(?:\.\d+)?)\s*(ohm|ohms|Ω|ओम)\b/i);
    if (earthMatch) {
      pushHit('earthing_ohm', parseFloat(earthMatch[1]), earthMatch, 88);
    }
  }

  // Roof Surface Condition
  const crackMatch = normalizedText.match(
    /\b(hairline\s+crack(?:s)?|cracks?\s+visible|damp(?:ness)?|moisture|seepage|efflorescence|darar|daraar|seelan|nemi|दरार|सीलर|सीलन|नमी)\b/i
  );
  const soundSurfaceMatch = normalizedText.match(
    /\b(surface\s+(?:good|clean|intact)|no\s+cracks?|koi\s+darar\s+nahi|chhat\s+saaf|साफ\s+सतह)\b/i
  );
  if (crackMatch) {
    pushHit('surface_condition', 'Visible hairline cracks / dampness noted', crackMatch, 84);
  } else if (soundSurfaceMatch) {
    pushHit('surface_condition', 'No visible cracks reported (visual only)', soundSurfaceMatch, 80);
  }

  // Shading Notes
  const shadeNoteMatch = normalizedText.match(
    /\b(water\s*tank|overhead\s*tank|staircase(?:\s*room)?|headroom|parapet\s*shadow|tree\s*shade|tanki|seedhi\s*room|टंकी|सीढ़ी\s*रूम)\b/i
  );
  if (shadeNoteMatch) {
    const matchedTerms = rawText.match(/\b(water\s*tank|overhead\s*tank|staircase(?:\s*room)?|headroom|parapet\s*shadow|tree\s*shade|tanki|seedhi\s*room|ac\s*outdoor\s*unit|टंकी|सीढ़ी\s*रूम)\b/gi) ?? [shadeNoteMatch[0]];
    pushHit('shading_notes', `Reported obstructions: ${Array.from(new Set(matchedTerms)).join(', ')}`, shadeNoteMatch, 85);
  }

  // Build readable English gloss showing normalized values
  const glossEn =
    detectedLanguage === 'en-IN'
      ? rawText
      : normalizedText !== rawText
      ? `Normalized: "${normalizedText}"`
      : rawText;

  return {
    normalizedText,
    glossEn,
    detectedLanguage,
    extractions,
    hedgesFound,
    missingMentions,
  };
}
