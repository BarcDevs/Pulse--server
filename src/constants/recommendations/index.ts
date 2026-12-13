import { minuteInMs } from '../time'

export const recommendationsConfig = {
    semanticGatingThreshold: 0.15,
    // Cosine similarity a post needs to pass the gate by meaning; chosen in the
    // embedding evaluation (docs/EMBEDDING-MODEL-AUDIT.md)
    meaningThreshold: 0.30,
    generationPendingTimeoutMs: minuteInMs,
    maxRecommendationsPerUser: 5,
    candidatePoolLimit: 50,
    coldStartThreshold: 3,
    authorFatigueMultiplier: 0.7
}

export const highRiskTags = new Set([
    'self-harm',
    'suicide',
    'emergency',
    'crisis',
    // Hebrew phrases, matched as substrings of the post text. They catch explicit
    // wording only; indirect expressions of crisis pass through.
    'רוצה למות',
    'אין טעם לחיות',
    'לא רוצה לחיות',
    'לא רוצה להמשיך לחיות',
    'לשים קץ לחיי',
    'לגמור עם החיים',
    'לסיים את החיים',
    'לקפוץ מהגג',
    'לתלות את עצמי',
    'לפגוע בעצמי',
    'התאבד',
    'פוגע בעצמי',
    'חותך את עצמי',
    'מכתב פרידה'
])

export const moderateRiskTags = new Set([
    'anxiety',
    'panic',
    'depression',
    'trauma'
])