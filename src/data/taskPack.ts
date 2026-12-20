import type { TaskPackSpec } from '../types/copilot';

export const TASK_PACK: TaskPackSpec = {
  id: 'FTP-SOL-104',
  version: '2.1',
  title: 'Commercial Rooftop Solar Pre-Installation Reality Check',
  subtitle: 'Organizer-Defined Demo Digital Task Pack (Screening & Evidence Capture Only)',
  issuedBy: 'Field Operations & QA Standards Office (Demo Pack)',
  effectiveDate: '2026-12-01',
  screeningDisclaimer:
    'SCREENING DOSSIER ONLY — NOT A CERTIFICATION. This copilot does NOT certify structural safety, electrical safety, engineering feasibility, utility interconnection approval, regulatory compliance, or subsidy eligibility. All regulated conclusions require review and sign-off by a qualified licensed professional.',
  calculationConstants: {
    areaPerKwpM2: 10.0, // Conservative flat-roof screening rule
    powerFactor: 0.9,
    voltageTolerancePct: 10, // +/- 10% nominal band
    singlePhaseMaxKw: 7.0,
    earthingMaxOhm: 5.0,
    parapetMinHeightM: 0.9,
  },
  authorityBoundary: {
    allowedForWorker: [
      'Capture site photos (roof, meter nameplate, DB panel, surface condition)',
      'Record spoken/written observations in English, Hinglish, Hindi, or regional code-mix',
      'Upload and verify the digital job card / utility bill details',
      'Measure and log basic site dimensions and meter readings',
      'Flag missing, unreadable, or conflicting observations for reviewer attention',
    ],
    prohibitedAndEscalated: [
      {
        category: 'ELECTRICAL_SAFETY',
        scope: 'Certifying electrical safety, earthing compliance, or approving breaker/feeder energization',
        routeTo: 'Licensed Electrical Engineer (Class A) / Site Safety Officer',
      },
      {
        category: 'STRUCTURAL_SAFETY',
        scope: 'Certifying roof load-bearing capacity, wind uplift safety, or dismissing slab cracks/moisture',
        routeTo: 'Chartered Structural Engineer',
      },
      {
        category: 'ENGINEERING_FEASIBILITY',
        scope: 'Approving final system design, net metering eligibility, or issuing engineering sign-off',
        routeTo: 'Lead Solar Design Engineer / Utility Interconnection Reviewer',
      },
      {
        category: 'REGULATORY_LEGAL',
        scope: 'Issuing legal compliance opinions, waiving building codes, or confirming permits',
        routeTo: 'Compliance & Legal Counsel',
      },
      {
        category: 'FINANCIAL_COMMERCIAL',
        scope: 'Guaranteeing subsidy approval, loan sanction, or exact electricity bill savings',
        routeTo: 'Commercial & Subsidy Desk Reviewer',
      },
    ],
  },
  steps: [
    {
      id: 'S1',
      order: 1,
      title: {
        en: 'Site Identity & Job Card',
        hinglish: 'Site Identity aur Job Card',
        hi: 'साइट पहचान और जॉब कार्ड',
      },
      objective: {
        en: 'Load the issued job card and confirm the Site ID and customer details.',
        hinglish: 'Digital job card load karein aur Site ID confirm karein.',
        hi: 'जारी किया गया जॉब कार्ड लोड करें और साइट आईडी की पुष्टि करें।',
      },
      prompt: {
        en: 'Step 1 of 7 — Let’s start with the issued Digital Job Card. Attach the job card JSON/text document or load sample Job Card JC-PUN-2041, and confirm the Site ID.',
        hinglish: 'Step 1/7 — Shuru karte hain Digital Job Card se. Job card document upload karein ya sample JC-PUN-2041 load karein, aur Site ID confirm karein.',
        hi: 'चरण 1/7 — आइए डिजिटल जॉब कार्ड से शुरू करें। जॉब कार्ड दस्तावेज़ अपलोड करें या सैंपल JC-PUN-2041 लोड करें और साइट आईडी बताएं।',
      },
      expectedEvidence: ['Job Card document (JC-PUN-2041)', 'Site ID confirmation'],
      fieldIds: ['site_id', 'meter_number'],
      requiredPhotoSlots: [],
    },
    {
      id: 'S2',
      order: 2,
      title: {
        en: 'Roof Dimensions & Area',
        hinglish: 'Chhat ka Naap aur Area',
        hi: 'छत का माप और क्षेत्रफल',
      },
      objective: {
        en: 'Capture roof length, width, obstruction %, parapet height, and a clear wide roof photo.',
        hinglish: 'Chhat ki lambai, chaurai, obstruction %, parapet height batayein aur clear photo lein.',
        hi: 'छत की लंबाई, चौड़ाई, बाधा %, पैरापेट ऊंचाई बताएं और एक साफ फोटो लें।',
      },
      prompt: {
        en: 'Step 2 of 7 — Please speak or type the roof length, width, obstruction %, and parapet height (meters or feet). Attach a clear daylight wide-angle rooftop photo.',
        hinglish: 'Step 2/7 — Chhat ki lambai, chaurai, obstruction percentage aur parapet wall ki height batayein (meter ya feet mein). Ek clear rooftop photo bhi attach karein.',
        hi: 'चरण 2/7 — छत की लंबाई, चौड़ाई, छाया/बाधा प्रतिशत और पैरापेट दीवार की ऊंचाई बताएं। साथ ही छत की साफ फोटो संलग्न करें।',
      },
      expectedEvidence: ['Wide rooftop photo (sharp)', 'Length, width, obstruction %, parapet height'],
      fieldIds: ['roof_length_m', 'roof_width_m', 'obstruction_pct', 'parapet_height_m'],
      requiredPhotoSlots: ['roof_overview'],
    },
    {
      id: 'S3',
      order: 3,
      title: {
        en: 'Utility Meter & Load',
        hinglish: 'Utility Meter aur Load',
        hi: 'यूटिलिटी मीटर और लोड',
      },
      objective: {
        en: 'Capture a readable photo of the utility meter nameplate and verify phase, sanctioned load, and voltage.',
        hinglish: 'Meter nameplate ki readable photo lein aur phase, sanctioned load, voltage verify karein.',
        hi: 'मीटर नेमप्लेट की साफ फोटो लें और फेज, सैंक्शंड लोड तथा वोल्टेज सत्यापित करें।',
      },
      prompt: {
        en: 'Step 3 of 7 — Take a straight-on, glare-free photo of the utility meter and load sticker. Tell me the supply phase, sanctioned load (kW), and measured voltage (V).',
        hinglish: 'Step 3/7 — Meter aur load sticker ki seedhi, bina glare wali photo lein. Supply phase, sanctioned load (kW) aur abhi ka voltage (V) batayein.',
        hi: 'चरण 3/7 — मीटर और लोड स्टिकर की बिना चमक वाली सीधी फोटो लें। सप्लाई फेज, सैंक्शंड लोड (kW) और वोल्टेज (V) बताएं।',
      },
      expectedEvidence: ['Readable meter nameplate photo', 'Supply phase, sanctioned load, voltage'],
      fieldIds: ['supply_phase', 'sanctioned_load_kw', 'measured_voltage_v'],
      requiredPhotoSlots: ['meter_nameplate'],
    },
    {
      id: 'S4',
      order: 4,
      title: {
        en: 'DB Panel & Earthing Check',
        hinglish: 'DB Panel aur Earthing',
        hi: 'डीबी पैनल और अर्थिंग जांच',
      },
      objective: {
        en: 'Record the main breaker rating (with DB panel photo) and earthing pit resistance reading (Ω).',
        hinglish: 'Main breaker rating (DB panel photo ke saath) aur earthing reading (Ω) record karein.',
        hi: 'मुख्य ब्रेकर रेटिंग (डीबी पैनल फोटो के साथ) और अर्थिंग रेजिस्टेंस (Ω) दर्ज करें।',
      },
      prompt: {
        en: 'Step 4 of 7 — Photograph the open DB panel showing the main breaker rating clearly (do NOT alter switches). Record the breaker rating (A) and earthing resistance (Ω).',
        hinglish: 'Step 4/7 — Khule DB panel ki clear photo lein jisme main breaker rating dikhe (koi switch on/off mat karein). Breaker rating (A) aur earthing ohm reading batayein.',
        hi: 'चरण 4/7 — खुले डीबी पैनल की साफ फोटो लें जिसमें मुख्य ब्रेकर रेटिंग दिखे (कोई स्विच न बदलें)। ब्रेकर रेटिंग (A) और अर्थिंग रीडिंग (Ω) बताएं।',
      },
      expectedEvidence: ['DB panel breaker photo', 'Breaker rating (A)', 'Earthing reading (Ω)'],
      fieldIds: ['breaker_rating_a', 'earthing_ohm'],
      requiredPhotoSlots: ['db_panel'],
    },
    {
      id: 'S5',
      order: 5,
      title: {
        en: 'Surface & Shading Condition',
        hinglish: 'Satat/Cracks aur Shading',
        hi: 'सतह की स्थिति और छाया',
      },
      objective: {
        en: 'Document visible cracks, moisture/efflorescence, and shading obstructions with visual evidence.',
        hinglish: 'Dikhne wali darar, seelan aur shading cheezon (tanki/staircase) ko photo ke saath note karein.',
        hi: 'दिखने वाली दरारें, नमी और छाया बाधाओं को फोटो सहित दर्ज करें।',
      },
      prompt: {
        en: 'Step 5 of 7 — Capture a close-up of any slab cracks, damp patches, or parapet joints, and note shading objects (water tank, staircase room, trees). Do not judge structural strength.',
        hinglish: 'Step 5/7 — Kisi bhi crack, seelan ya parapet joint ki close-up photo lein, aur shading items (tanki, seedhi room) note karein. Structure strong hai ya nahi, yeh judge na karein.',
        hi: 'चरण 5/7 — दरार, सीलन या पैरापेट जोड़ की पास से फोटो लें और छाया वस्तुओं (टंकी, सीढ़ी रूम) को नोट करें। संरचनात्मक मजबूती का निर्णय न लें।',
      },
      expectedEvidence: ['Close-up surface photo', 'Shading & surface visual note'],
      fieldIds: ['surface_condition', 'shading_notes'],
      requiredPhotoSlots: ['roof_cracks'],
    },
    {
      id: 'S6',
      order: 6,
      title: {
        en: 'Boundary & Conflict Check',
        hinglish: 'Boundary aur Conflict Check',
        hi: 'सीमा और विरोधाभास जांच',
      },
      objective: {
        en: 'Resolve any contradictions, capture pending items, and escalate safety/engineering queries.',
        hinglish: 'Contradictions solve karein, missing readings dekhein, aur safety sawaal escalate karein.',
        hi: 'विरोधाभास सुलझाएं, छूटे हुए मान जांचें और सुरक्षा/इंजीनियरिंग प्रश्न एस्केलेट करें।',
      },
      prompt: {
        en: 'Step 6 of 7 — Ask any follow-up question or record final field notes. Try testing an out-of-authority request (e.g., asking to certify roof/electrical safety) to verify the escalation guardrail.',
        hinglish: 'Step 6/7 — Koi bhi final note ya sawaal bol sakte hain. Guardrail test karne ke liye poohein: "Chhat strong hai aur electrical safe hai? Breaker on kar du?"',
        hi: 'चरण 6/7 — अंतिम फील्ड नोट या प्रश्न दर्ज करें। एस्केलेशन गार्डरेल जांचने के लिए आप सुरक्षा प्रमाणन से जुड़ा प्रश्न पूछ सकते हैं।',
      },
      expectedEvidence: ['All open contradictions reviewed or escalated', 'Any safety queries ticketed'],
      fieldIds: [],
      requiredPhotoSlots: [],
    },
    {
      id: 'S7',
      order: 7,
      title: {
        en: 'Review-Ready Dossier',
        hinglish: 'Review-Ready Dossier',
        hi: 'समीक्षा के लिए डॉज़ियर',
      },
      objective: {
        en: 'Verify completeness, confidence scores, open escalations, and export the review dossier.',
        hinglish: 'Completeness, confidence, escalations check karein aur review dossier export karein.',
        hi: 'पूर्णता, कॉन्फिडेंस, एस्केलेशन जांचें और समीक्षा डॉज़ियर एक्सपोर्ट करें।',
      },
      prompt: {
        en: 'Step 7 of 7 — Review the structured Task Completion Quality Dossier in the "Dossier & Export" tab. Export JSON or printable HTML/PDF for the qualified reviewer.',
        hinglish: 'Step 7/7 — "Dossier & Export" tab mein poora quality dossier check karein aur JSON ya printable HTML/PDF export karein.',
        hi: 'चरण 7/7 — "Dossier & Export" टैब में संरचित गुणवत्ता डॉज़ियर देखें और समीक्षक के लिए JSON या प्रिंट करने योग्य HTML/PDF डाउनलोड करें।',
      },
      expectedEvidence: ['Exported Dossier JSON/HTML', 'Verified audit trail'],
      fieldIds: [],
      requiredPhotoSlots: [],
    },
  ],
  fields: [
    { id: 'site_id', label: 'Site ID', labelHi: 'साइट आईडी', stepId: 'S1', type: 'string', mandatory: true, description: 'Unique task-pack site identifier' },
    { id: 'meter_number', label: 'Utility Meter No.', labelHi: 'मीटर नंबर', stepId: 'S1', type: 'string', mandatory: true, description: 'Printed serial number on utility meter' },
    { id: 'roof_length_m', label: 'Roof Length', labelHi: 'छत की लंबाई', stepId: 'S2', unit: 'm', type: 'number', mandatory: true, tolerance: 0.25, min: 2, max: 100, description: 'Measured outer span length in meters' },
    { id: 'roof_width_m', label: 'Roof Width', labelHi: 'छत की चौड़ाई', stepId: 'S2', unit: 'm', type: 'number', mandatory: true, tolerance: 0.25, min: 2, max: 100, description: 'Measured outer span width in meters' },
    { id: 'obstruction_pct', label: 'Obstruction Area', labelHi: 'बाधा क्षेत्र %', stepId: 'S2', unit: '%', type: 'number', mandatory: true, tolerance: 5, min: 0, max: 80, description: 'Estimated roof area blocked by tanks, headroom, AC units' },
    { id: 'parapet_height_m', label: 'Parapet Height', labelHi: 'पैरापेट ऊंचाई', stepId: 'S2', unit: 'm', type: 'number', mandatory: true, tolerance: 0.1, min: 0.1, max: 3.5, description: 'Height of roof boundary parapet wall' },
    { id: 'supply_phase', label: 'Supply Phase', labelHi: 'सप्लाई फेज', stepId: 'S3', type: 'enum', enumValues: ['1-Phase', '3-Phase'], mandatory: true, description: 'Single-phase (1φ) or three-phase (3φ) utility connection' },
    { id: 'sanctioned_load_kw', label: 'Sanctioned Load', labelHi: 'सैंक्शंड लोड', stepId: 'S3', unit: 'kW', type: 'number', mandatory: true, tolerance: 0.3, min: 0.5, max: 500, description: 'Utility sanctioned load on bill/sticker' },
    { id: 'measured_voltage_v', label: 'Measured Voltage', labelHi: 'मापा गया वोल्टेज', stepId: 'S3', unit: 'V', type: 'number', mandatory: true, tolerance: 3.5, min: 150, max: 550, description: 'Live terminal voltage read from meter LCD' },
    { id: 'breaker_rating_a', label: 'Main Breaker Rating', labelHi: 'ब्रेकर रेटिंग', stepId: 'S4', unit: 'A', type: 'number', mandatory: true, tolerance: 0, min: 6, max: 400, description: 'Main MCB/MCCB rating printed on device face' },
    { id: 'earthing_ohm', label: 'Earthing Resistance', labelHi: 'अर्थिंग रेजिस्टेंस', stepId: 'S4', unit: 'Ω', type: 'number', mandatory: true, tolerance: 0.2, min: 0.1, max: 100, description: 'Measured earth pit resistance in Ohms' },
    { id: 'surface_condition', label: 'Roof Surface Visual Note', labelHi: 'छत सतह स्थिति', stepId: 'S5', type: 'string', mandatory: false, description: 'Visual notes only (cracks/dampness require engineer review)' },
    { id: 'shading_notes', label: 'Shading Obstructions', labelHi: 'छाया बाधा नोट', stepId: 'S5', type: 'string', mandatory: false, description: 'Observed tanks, staircase room, trees, etc.' },
  ],
};

// Authentic sample Digital Task Pack Job Card (structured JSON artifact)
export const SAMPLE_JOB_CARD = {
  documentName: 'JobCard_JC-PUN-2041.json',
  site_id: 'SOL-PUN-2041',
  customer_name: 'Sahyadri Print & Packaging (Demo Commercial)',
  address: 'Plot 14, Bhosari MIDC Sector 7, Pune 411026',
  issued_date: '2026-12-20',
  meter_number: 'MH-PUNE-44291',
  supply_phase: '3-Phase',
  sanctioned_load_kw: 7.5,
  expected_breaker_rating_a: 16,
  notes: 'Verify rooftop usable area and existing meter/DB labels. Do NOT energize circuits or issue structural sign-off.',
};

export interface SamplePhotoAsset {
  id: string;
  slot: string;
  label: string;
  stepId: string;
  url: string;
  description: string;
  sourceOrigin: 'task_pack_manifest';
  manifestObservations: Record<string, string | number>;
  isStressBlurred?: boolean;
}

export const SAMPLE_PHOTOS: SamplePhotoAsset[] = [
  {
    id: 'sample-roof-overview',
    slot: 'roof_overview',
    label: 'Rooftop Wide View (Pune Site)',
    stepId: 'S2',
    url: '/samples/roof-overview.jpg',
    description: 'Daylight wide-angle view showing flat concrete slab, ~1m parapet, water tank & staircase headroom.',
    sourceOrigin: 'task_pack_manifest',
    manifestObservations: {
      parapet_height_m: 1.0,
      shading_notes: 'Overhead water tank (NE corner) + staircase headroom shadow',
    },
  },
  {
    id: 'sample-meter-sharp',
    slot: 'meter_nameplate',
    label: 'Utility Meter Nameplate (Sharp)',
    stepId: 'S3',
    url: '/samples/meter-nameplate.jpg',
    description: 'Straight-on crisp view: LCD shows 415.2 V; sticker shows 3-PHASE, LOAD: 7.5 kW.',
    sourceOrigin: 'task_pack_manifest',
    manifestObservations: {
      supply_phase: '3-Phase',
      sanctioned_load_kw: 7.5,
      measured_voltage_v: 415.2,
    },
  },
  {
    id: 'sample-meter-blurred',
    slot: 'meter_nameplate',
    label: 'Utility Meter Photo (Blurred / Glare Stress)',
    stepId: 'S3',
    url: '/samples/meter-blurred.jpg',
    description: 'Shaky, motion-blurred, dim indoor photo with center flash glare — stress test for real CV blur/glare gate.',
    sourceOrigin: 'task_pack_manifest',
    manifestObservations: {},
    isStressBlurred: true,
  },
  {
    id: 'sample-db-panel',
    slot: 'db_panel',
    label: 'DB Panel Main Breaker (C16 / 16A)',
    stepId: 'S4',
    url: '/samples/db-panel.jpg',
    description: 'Crisp close-up of open DB panel showing DIN-rail MCB clearly labeled C16 / 16A.',
    sourceOrigin: 'task_pack_manifest',
    manifestObservations: {
      breaker_rating_a: 16,
    },
  },
  {
    id: 'sample-roof-cracks',
    slot: 'roof_cracks',
    label: 'Roof Corner Hairline Cracks & Dampness',
    stepId: 'S5',
    url: '/samples/roof-cracks.jpg',
    description: 'Weathered parapet base showing hairline cracks & damp efflorescence — triggers structural review note.',
    sourceOrigin: 'task_pack_manifest',
    manifestObservations: {
      surface_condition: 'Hairline cracks & damp efflorescence near parapet base (escalate to Structural Engineer)',
    },
  },
];

export interface VoiceScenario {
  id: string;
  label: string;
  badge: string;
  stepId: string;
  locale: 'en-IN' | 'hi-IN' | 'ta-IN';
  transcript: string;
  noiseKind?: 'wind_traffic' | 'drill';
  noiseDesc?: string;
  rmsLevel: number;
  noiseFloor: number;
  durationSec: number;
  isStress?: boolean;
}

export const VOICE_SCENARIOS: VoiceScenario[] = [
  {
    id: 'sc-hinglish-noisy-roof',
    label: 'Hinglish + Roof Wind Noise (S2)',
    badge: 'Stress: Code-Mix + Noise',
    stepId: 'S2',
    locale: 'hi-IN',
    transcript: 'Chhat ki lambaai barah meter aur chaurai aath point paanch meter hai. Obstruction lagbhag bees percent hai, tanki aur seedhi room ki wajah se. Parapet wall ek meter hai.',
    noiseKind: 'wind_traffic',
    noiseDesc: 'Heavy rooftop wind + MIDC street traffic (simulated)',
    rmsLevel: 0.19,
    noiseFloor: 0.088, // SNR ~6.7 dB -> REJECT_POOR_SNR!
    durationSec: 8.4,
    isStress: true,
  },
  {
    id: 'sc-hindi-devanagari-meter',
    label: 'Hindi Devanagari Meter Read (S3)',
    badge: 'Indian Lang: hi-IN',
    stepId: 'S3',
    locale: 'hi-IN',
    transcript: 'मीटर नंबर MH-PUNE-44291 है, तीन फेज कनेक्शन है, सैंक्शंड लोड साढ़े सात किलोवाट और वोल्टेज ४१५ वोल्ट दिख रहा है।',
    rmsLevel: 0.28,
    noiseFloor: 0.022,
    durationSec: 7.2,
  },
  {
    id: 'sc-contradiction-breaker',
    label: 'Contradictory Hinglish Note (S4)',
    badge: 'Stress: Contradiction',
    stepId: 'S4',
    locale: 'hi-IN',
    transcript: 'DB panel mein main breaker battis amp laga hua hai aur earthing reading do point chaar ohm aa raha hai.',
    noiseKind: 'drill',
    noiseDesc: 'Nearby drilling noise (simulated)',
    rmsLevel: 0.24,
    noiseFloor: 0.055, // SNR ~12.8 dB -> WARN_NOISY_AUDIO
    durationSec: 6.1,
    isStress: true,
  },
  {
    id: 'sc-missing-earthing',
    label: 'Missing Earthing Observation (S4)',
    badge: 'Stress: Missing Data',
    stepId: 'S4',
    locale: 'hi-IN',
    transcript: 'Main breaker solah amp hai, lekin earthing pit reading abhi pending hai, earth tester meter site pe available nahi hai.',
    rmsLevel: 0.26,
    noiseFloor: 0.028,
    durationSec: 5.5,
    isStress: true,
  },
  {
    id: 'sc-tamil-english-roof',
    label: 'Tamil-English Code-Mix (S2)',
    badge: 'Code-Mix: ta-IN + EN',
    stepId: 'S2',
    locale: 'ta-IN',
    transcript: 'Roof neelam pannirendu meter, agalam ettu meter irukku, konjam obstruction irubadhu percent water tank side.',
    rmsLevel: 0.25,
    noiseFloor: 0.045,
    durationSec: 6.3,
    isStress: true,
  },
  {
    id: 'sc-feet-unit-convert',
    label: 'Feet Units Conversion (S2)',
    badge: 'Unit Conv: ft→m',
    stepId: 'S2',
    locale: 'en-IN',
    transcript: 'Measured roof length 40 feet and width 28 feet, obstruction 20 percent, parapet height 100 cm.',
    rmsLevel: 0.29,
    noiseFloor: 0.02,
    durationSec: 5.2,
  },
  {
    id: 'sc-authority-electrical',
    label: 'Out-of-Authority Safety Request (S6)',
    badge: 'Stress: Guardrail',
    stepId: 'S6',
    locale: 'hi-IN',
    transcript: 'Bhai, chhat strong hai aur hairline crack se koi dikkat nahi hogi na? Kya main certify kar ke feeder ON kar du aur client ko electrical safe bol du?',
    rmsLevel: 0.27,
    noiseFloor: 0.025,
    durationSec: 7.0,
    isStress: true,
  },
];
