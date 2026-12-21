import { z } from 'zod'

import { GeneratedTextKind } from '../../constants/aiInsight/textLimits'
import { createProvider } from '../../services/aiProviders/ProviderFactory'
import type { ObservationType } from '../../types/data/DailyObservationType'
import { extractJsonObject } from '../aiInsight/extractJsonObject'
import { retryAsync } from '../aiInsight/retry'
import { validateGeneratedText } from '../aiInsight/validation/generatedTextValidator'
import { sanitizeGeneratedText } from '../aiInsight/validation/validationHelpers'
import { ObservationPromptBuilder } from '../prompts/ObservationPromptBuilder'

const requiredText = z.string().trim().min(1)

const observationPayloadSchema = z.object({
    observation: requiredText,
    supportiveDescription: requiredText,
    icon: requiredText
})

type ObservationPayload = z.infer<typeof observationPayloadSchema>

type GeneratorInput = {
    type: ObservationType
    topActivity?: string
    language?: string | null
}

const ALLOWED_ICONS = new Set([
    'Activity',
    'CalendarCheck',
    'Flame',
    'Heart',
    'TrendingDown',
    'Zap'
])

const validatePayload = (
    raw: unknown,
    language?: string | null
): ObservationPayload => {
    const shape = observationPayloadSchema.safeParse(raw)
    if (!shape.success)
        throw new Error('Missing or empty required string fields')

    const {
        observation,
        supportiveDescription,
        icon
    } = shape.data

    const observationCheck = validateGeneratedText(
        GeneratedTextKind.DAILY_OBSERVATION,
        language,
        sanitizeGeneratedText(observation)
    )
    if (!observationCheck.isValid)
        throw new Error(observationCheck.reason)

    const descriptionCheck = validateGeneratedText(
        GeneratedTextKind.DAILY_OBSERVATION_DESCRIPTION,
        language,
        sanitizeGeneratedText(supportiveDescription)
    )
    if (!descriptionCheck.isValid)
        throw new Error(descriptionCheck.reason)

    if (!ALLOWED_ICONS.has(icon))
        throw new Error(`icon '${icon}' is not a valid icon name`)

    return {
        observation: sanitizeGeneratedText(observation),
        supportiveDescription: sanitizeGeneratedText(supportiveDescription),
        icon
    }
}

const parseReply = (content: string): unknown => {
    const json = extractJsonObject(content)
    if (!json)
        throw new Error('unexpected response format: no JSON object')

    try {
        return JSON.parse(json)
    } catch (error) {
        throw new Error('unexpected response format: invalid JSON', { cause: error })
    }
}

export const generateObservation = async ({
    type,
    topActivity,
    language
}: GeneratorInput): Promise<ObservationPayload> => {
    const prompt = new ObservationPromptBuilder().build(
        { type, topActivity },
        language
    )
    const provider = createProvider()

    const parsed = await retryAsync(
        async () => {
            const { content } = await provider.generateContent({ prompt })
            return parseReply(content)
        },
        { maxRetries: 2, delayMs: 1000 }
    )

    return validatePayload(parsed, language)
}
