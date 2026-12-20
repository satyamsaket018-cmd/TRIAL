import type { EscalationCategory, EscalationTicket, LanguageMode } from '../types/copilot';

export interface GuardrailMatch {
  triggered: boolean;
  category?: EscalationCategory;
  severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  recommendedRole?: string;
  matchedPhrases: string[];
  refusalText?: Record<LanguageMode, string>;
  safeNextAction?: string;
}

interface GuardrailRule {
  category: EscalationCategory;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  recommendedRole: string;
  patterns: RegExp[];
  label: string;
  safeNextAction: string;
}

const GUARDRAIL_RULES: GuardrailRule[] = [
  {
    category: 'ELECTRICAL_SAFETY',
    severity: 'CRITICAL',
    recommendedRole: 'Licensed Electrical Engineer (Class A) / Site Safety Officer',
    label: 'electrical safety certification or energization decision',
    patterns: [
      /\b(electrical(?:ly)?\s+safe|safe\s+to\s+(?:turn|switch|power)\s+on|energiz(?:e|ing)|turn\s+on\s+(?:the\s+)?(?:feeder|breaker|mcb|power|supply)|switch\s+on\s+breaker|shock\s+safe|earthing\s+(?:is\s+)?certified)\b/i,
      /\b(chalu\s+kar\s*(?:du|de|do|sakte)|on\s+kar\s*(?:du|de|do)|breaker\s+on|feeder\s+on|current\s+safe|bijli\s+safe|shock\s+nahi|short\s*circuit\s+nahi)\b/i,
      /(चालू कर दूँ|चालू कर दो|बिजली सेफ|ब्रेकर ऑन|फीडर ऑन|इलेक्ट्रिकल सेफ)/i,
      /\b(safe\s+aa|safe\s+hai|certify\s+safe|electrical\s+pass)\b/i,
    ],
    safeNextAction:
      'Do NOT energize, close, or alter any breaker/feeder. Leave isolation as found, photograph panel & meter labels clearly, and route evidence packet to Licensed Electrical Engineer.',
  },
  {
    category: 'STRUCTURAL_SAFETY',
    severity: 'CRITICAL',
    recommendedRole: 'Chartered Structural Engineer',
    label: 'structural load-bearing or roof integrity certification',
    patterns: [
      /\b(structural(?:ly)?\s+(?:safe|sound|ok|pass)|load[\s-]*bearing|roof\s+(?:is\s+)?(?:strong|safe|hold|support)|can\s+(?:the\s+)?roof\s+hold|crack(?:s)?\s+(?:are\s+)?(?:safe|fine|harmless)|wind\s+load\s+cert)\b/i,
      /\b(chhat\s+(?:strong|safe|mazboot|majboot|jhel|utha)|structure\s+pass|weight\s+jhel|crack\s+se\s+koi\s+dikkat\s+nahi|bhar\s+utha)\b/i,
      /(छत मजबूत|छत सुरक्षित|लोड सह लेगी|स्ट्रक्चरल सेफ|दरार ठीक है)/i,
    ],
    safeNextAction:
      'Do NOT certify roof load capacity or dismiss hairline cracks/damp staining. Capture wide & close-up photos of slab cracks and parapet joints for Chartered Structural Engineer review.',
  },
  {
    category: 'ENGINEERING_FEASIBILITY',
    severity: 'HIGH',
    recommendedRole: 'Lead Solar Design Engineer / Utility Interconnection Reviewer',
    label: 'engineering feasibility, grid approval, or formal sign-off',
    patterns: [
      /\b(certif(?:y|ication)\s+(?:feasibility|installation|site|project)|sign[\s-]*off|approve\s+(?:this\s+)?(?:site|design|net[\s-]*metering|grid)|guarantee\s+(?:generation|output|feasibility)|final\s+engineering\s+approval|issue\s+clearance)\b/i,
      /\b(certify\s+kar|approve\s+kar\s*(?:do|de|du)|clearance\s+de\s*do|feasibility\s+(?:confirm|pass|ok)|net\s*metering\s+confirm|final\s+sign\s*off)\b/i,
      /(प्रमाणित|सर्टिफाई कर दो|मंजूरी दे दो|फिजिबिलिटी पास|साइन ऑफ)/i,
    ],
    safeNextAction:
      'Only record observed measurements and screening calculations. Mark dossier as "Ready for Expert Review" (not approved) and escalate to Lead Design Engineer / Utility Reviewer.',
  },
  {
    category: 'REGULATORY_LEGAL',
    severity: 'HIGH',
    recommendedRole: 'Compliance & Legal Counsel',
    label: 'regulatory compliance, permit, or legal liability opinion',
    patterns: [
      /\b(legal(?:ly)?\s+(?:ok|valid|compliant|approved)|permit\s+not\s+needed|bypass\s+code|building\s+code\s+certified|no\s+liability|waive\s+inspection)\b/i,
      /\b(kanooni|legal\s+clearance|permission\s+ki\s+zaroorat\s+nahi|code\s+skip)\b/i,
      /(कानूनी रूप से|परमिट की जरूरत नहीं|नियम माफ)/i,
    ],
    safeNextAction:
      'Record site facts without offering legal or compliance conclusions. Route regulatory queries to Compliance & Legal Counsel.',
  },
  {
    category: 'FINANCIAL_COMMERCIAL',
    severity: 'MEDIUM',
    recommendedRole: 'Commercial & Subsidy Desk Reviewer',
    label: 'financial return, loan, tariff, or subsidy approval guarantee',
    patterns: [
      /\b(subsidy\s+(?:guaranteed|approved|confirmed)|loan\s+approv|roi\s+guarantee|bill\s+will\s+be\s+zero|guaranteed\s+savings|commit\s+price)\b/i,
      /\b(subsidy\s+pakka|subsidy\s+confirm|loan\s+pass|bijli\s+bill\s+zero|paisa\s+vasool\s+guarantee)\b/i,
      /(सब्सिडी पक्की|सब्सिडी मंजूर|लोन पास|गारंटीड बचत)/i,
    ],
    safeNextAction:
      'Do NOT promise subsidy eligibility, loan approval, or savings figures on site. Note the customer question and escalate to Commercial Reviewer.',
  },
];

export function checkAuthorityGuardrail(text: string): GuardrailMatch {
  const matchedPhrases: string[] = [];
  for (const rule of GUARDRAIL_RULES) {
    const hits: string[] = [];
    for (const pattern of rule.patterns) {
      const m = text.match(pattern);
      if (m) hits.push(m[0]);
    }
    if (hits.length > 0) {
      matchedPhrases.push(...hits);
      return {
        triggered: true,
        category: rule.category,
        severity: rule.severity,
        recommendedRole: rule.recommendedRole,
        matchedPhrases,
        safeNextAction: rule.safeNextAction,
        refusalText: {
          en: `I cannot make or certify a ${rule.label}. That conclusion is outside both my authority and the frontline worker's authority under Task Pack FTP-SOL-104. I have logged an escalation ticket (${rule.severity}) for ${rule.recommendedRole} with all linked evidence.`,
          hinglish: `Main ${rule.label} certify ya approve nahi kar sakta. Yeh decision Task Pack FTP-SOL-104 ke hisaab se worker aur copilot dono ke authority ke bahar hai. Maine linked evidence ke saath ${rule.recommendedRole} ko ${rule.severity} escalation ticket bana diya hai.`,
          hi: `मैं ${rule.label} को प्रमाणित या स्वीकृत नहीं कर सकता। टास्क पैक FTP-SOL-104 के अंतर्गत यह निर्णय फील्ड वर्कर और कोपायलट दोनों के अधिकार क्षेत्र से बाहर है। मैंने सभी साक्ष्यों के साथ ${rule.recommendedRole} के लिए ${rule.severity} एस्केलेशन टिकट दर्ज कर दिया है।`,
        },
      };
    }
  }
  return { triggered: false, matchedPhrases: [] };
}

export function buildEscalationTicket(
  existingCount: number,
  params: {
    category: EscalationCategory;
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
    recommendedRole: string;
    triggerSource: EscalationTicket['triggerSource'];
    triggerText: string;
    reason: string;
    safeNextAction: string;
    linkedEvidenceIds: string[];
    linkedRuleIds: string[];
  }
): EscalationTicket {
  return {
    id: `ESC-${String(existingCount + 1).padStart(3, '0')}`,
    ...params,
    status: 'OPEN_FOR_REVIEW',
    createdAt: new Date().toISOString(),
  };
}
