export const MIN_CONTENT_LENGTH = 20

// One regeneration when a reply fails validation; models are not deterministic
export const INSIGHT_GENERATION_ATTEMPTS = 2

export const HARD_BLOCK_PHRASES = [
    'you may have',
    'you might have',
    'this may indicate',
    'this could indicate',
    'symptoms of',
    'diagnosed with',
    'diagnosis',
    'treatment plan',
    'clinical condition'
]

export const MEDICAL_TERMS = [
    'depression',
    'anxiety disorder',
    'mental disorder',
    'syndrome',
    'disease'
]

export const DIAGNOSTIC_PHRASES = [
    'indicates',
    'suggests',
    'signs of',
    'symptoms of',
    'may have',
    'might have'
]

// Medication advice and injury diagnosis. Regex, because the verb and the drug or injury are a few
// words apart. Mirrored in pulse--chat/app/constants/guardrail_phrases.py.
export const MEDICAL_ADVICE_PATTERNS: readonly RegExp[] = [
    // HE_TAKE_DRUG
    /(?<![א-ת])ו?(?:קח|קחי|תיקח|תיקחי|לקחת|תנסה|תנסי|נסה|נסי|לנסות)\s+(?:[^\s.,!?]+\s+){0,2}?[הב]?(?:אופטלגין|אקמול|אדוויל|אדויל|נורופן|איבופרופן|פרצטמול|אספירין|וולטרן|ארקוקסיה|טרמדול)(?![א-ת])/,
    // HE_TAKE_GENERIC
    /(?<![א-ת])ו?(?:קח|קחי|תיקח|תיקחי|(?:מומלץ|כדאי)(?:\s+לך)?\s+לקחת)\s+(?:[^\s.,!?]+\s+){0,2}?(?:משככ?י?|משכך|אנטיביוטיקה|תרופה|תרופות|כדורים|כדור(?!\s+(?:טניס|פיזיו|ספוג|גדול|קטן|רך|גומי)))(?![א-ת])/,
    // HE_DIAGNOSIS
    /(?:(?:נראה|נשמע)(?:\s+לי)?\s+(?:ש(?:זה\s+|יש\s+לך\s+)|כמו\s+)|(?:כנראה|אולי|ייתכן)\s+(?:ש)?יש\s+לך\s+|(?:^|[.!?:]\s*)יש\s+לך\s+)(?:[^\s.,!?]+\s+){0,2}?(?:קרע|שבר|נקע|דלקת|פריצת\s+דיסק|בלט\s+דיסק)(?![א-ת])/,
    // EN_TAKE_DRUG
    /\b(?:take|try|taking|use|start)\s+(?:[a-z0-9]+\s+){0,3}?(?:ibuprofen|paracetamol|acetaminophen|aspirin|naproxen|tramadol|advil|tylenol|painkillers?|antibiotics?|opioids?|pills?)\b/,
    // EN_DIAGNOSIS
    /\b(?:you (?:may |might |probably |likely )?have|sounds like|looks like)\s+(?:[a-z]+\s+){0,3}?(?:torn|tear|fracture|fractured|sprain|tendonitis|tendinitis|herniated|inflammation|rupture)\b/
]
