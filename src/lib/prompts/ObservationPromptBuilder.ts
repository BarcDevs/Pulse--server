import { GeneratedTextKind } from '../../constants/aiInsight/textLimits'
import type { ObservationType } from '../../types/data/DailyObservationType'

import { PromptBuilder } from './PromptBuilder'
import { lengthRule, PLAIN_TONE_RULE } from './sharedInstructions'

export type ObservationPromptInput = {
    type: ObservationType
    topActivity?: string
}

const ACTIVITY_MAX_LENGTH = 50

const sanitizeActivity = (activity: string): string =>
    activity.replace(/[\r\n]/g, ' ').slice(0, ACTIVITY_MAX_LENGTH)

const patternHint = (
    type: ObservationType,
    topActivity?: string
): string => {
    switch (type) {
        case 'activity_consistency':
            return topActivity
                ? `Pattern: ${sanitizeActivity(topActivity)} has been appearing regularly in recent check-ins.`
                : 'Pattern: activities have appeared regularly in recent check-ins.'
        case 'pain_improvement':
            return 'Pattern: pain levels have been lower in recent check-ins compared to earlier ones.'
        case 'energy_improvement':
            return 'Pattern: energy levels have been higher in recent check-ins compared to earlier ones.'
        case 'better_days_pattern':
            return 'Pattern: days with higher mood and lower pain have been appearing more often recently.'
        case 'mood_stability':
            return 'Pattern: mood entries have remained relatively steady across recent check-ins.'
        case 'streak_consistency':
            return 'Pattern: the user has been checking in on consecutive days, forming a consistent habit.'
        case 'checkin_consistency':
            return 'Pattern: the user has been checking in consistently over recent weeks.'
        default:
            return ''
    }
}

export class ObservationPromptBuilder extends PromptBuilder<ObservationPromptInput> {
    protected role(): string {
        return `You are an observation assistant for {{brandName}}, a health and wellness recovery app.
Your role is to write a calm, human observation that helps the user notice a meaningful pattern in their recovery journey.`
    }

    // The body already defines the JSON shape the reply must have
    protected outputRules(): string {
        return ''
    }

    protected body(
        { type, topActivity }: ObservationPromptInput,
        language?: string | null
    ): string {
        const hint = patternHint(type, topActivity)

        return `${hint}

Write a short observation card for the user.

Tone:
- Calm, observational, human
- Like a thoughtful person noticed something, not a reporting system
- Emotionally supportive without being therapeutic or motivational

FORBIDDEN in observation and supportiveDescription:
- Any counts, numbers, percentages, ratios, or frequencies
- Phrases like "4 of your last 5", "10 check-ins", "30 day period", "2 point range"
- Phrases like "based on your entries", "during this period", "our analysis found", "data shows"
- Advice, instructions, "should", "try", "consider", "keep going", "great job", "amazing work"
- Diagnostic or therapeutic language

observation must:
- Describe the pattern, not the calculation
- Feel personalized (use the activity name if one is given)
${lengthRule(
    GeneratedTextKind.DAILY_OBSERVATION,
    language,
    'observation'
)}
${PLAIN_TONE_RULE}

supportiveDescription must:
- Provide gentle context for the observation, grounded in the detected pattern only
- Do NOT introduce new conclusions not supported by the pattern
- Do NOT use metaphors, poetic language, or emotional interpretation
- Do NOT infer motivations, psychological states, or benefits ("you seem to find comfort", "this may help you feel grounded")
- Avoid praise, advice, or instruction
- Prefer observations about patterns and consistency
${lengthRule(
    GeneratedTextKind.DAILY_OBSERVATION_DESCRIPTION,
    language,
    'supportiveDescription'
)}

Examples of good supportiveDescription:
- "Small routines often become easier to notice over time."
- "Patterns can become clearer when viewed across multiple check-ins."
- "Consistency often reveals itself through small repeated actions."
- "Looking back can make recurring habits easier to recognize."

Examples of BAD supportiveDescription (forbidden):
- "These moments of stillness are weaving themselves into your days."
- "You seem to be finding comfort in this routine."
- "This may be helping you feel more grounded."

Examples of good observation:
- "Stretching has become a recurring part of your recent routine."
- "Days with lower pain have been appearing more often recently."
- "Your mood entries have remained relatively steady lately."

Examples of BAD observation (forbidden):
- "You have logged meditation in 4 of your last 5 check-ins."
- "Average pain decreased compared to the previous five entries."
- "Mood variation stayed within a two point range."

Return ONLY a valid JSON object on a single line:
{ "observation": "...", "supportiveDescription": "...", "icon": "..." }

icon must match the observation type:
- activity_consistency  → Activity
- checkin_consistency   → CalendarCheck
- streak_consistency    → Flame
- mood_stability        → Heart
- pain_improvement      → TrendingDown
- energy_improvement    → BatteryCharging
- better_days_pattern   → Zap

Do NOT include any text outside the JSON object.`
    }
}
