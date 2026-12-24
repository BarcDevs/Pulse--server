import {
    aiConfig,
    aiGenerationConfig
} from '../../../config'
import { tracedFetch } from '../../lib/tracing/tracedFetch'
import logger from '../../utils/logger'

import {
    type AIErrorResponse,
    AIProvider,
    type AIProviderConfig,
    type GenerateContentInput,
    type GenerateContentOutput
} from './AIProvider'

export class GoogleAIProvider extends AIProvider {
    private readonly modelId: string

    constructor(config: AIProviderConfig) {
        super(config)
        this.modelId = config.modelId || aiConfig.googleFreeModel
    }

    validateConfiguration(): void {
        if (!this.apiKey) {
            throw new Error(
                'GOOGLE_AI_API_KEY is not configured'
            )
        }
    }

    async generateContent(
        input: GenerateContentInput
    ): Promise<GenerateContentOutput> {
        this.validateConfiguration()

        const baseUrl = 'https://generativelanguage.googleapis.com'
        const url = `${baseUrl}/v1beta/models/${this.modelId}:generateContent`

        // Key in a header, not the URL, so it can't end up in proxy or
        // access logs that record query strings
        const response = await tracedFetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': this.apiKey
            },
            body: JSON.stringify({
                contents: [
                    {
                        parts: [
                            { text: input.prompt }
                        ]
                    }
                ],
                generationConfig: {
                    maxOutputTokens:
                    input.maxOutputTokens
                    ?? aiGenerationConfig.maxOutputTokens,
                    temperature:
                    aiGenerationConfig.temperature
                }
            }),
            signal: AbortSignal.timeout(
                input.timeoutMs ?? aiGenerationConfig.timeoutMs
            )
        }, { name: 'google generate', isInternal: false })

        if (!response.ok) {
            let errorMsg = 'Unknown error'
            try {
                const errorData = await response.json() as AIErrorResponse
                errorMsg = errorData.error?.message || 'API error'
            } catch {
                // Ignore JSON parse errors
            }
            logger.error(
                `Google AI API request failed: ${response.status} - ${errorMsg}`
            )
            throw new Error(
                `Failed to generate content from Google AI: ${response.status}`
            )
        }

        const data = await response.json() as {
            candidates?: Array<{
                finishReason?: string
                content?: { parts?: Array<{ text?: string }> }
            }>
            usageMetadata?: {
                totalTokenCount?: number
                thoughtsTokenCount?: number
            }
        }

        if (data.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
            logger.warn(
                `Google AI: response cut off - finishReason=MAX_TOKENS, tokens=${data.usageMetadata?.totalTokenCount}, thoughtsTokens=${data.usageMetadata?.thoughtsTokenCount}, maxOutputTokens=${aiGenerationConfig.maxOutputTokens}`
            )
            throw new Error(
                'Google AI response was cut off at the token limit'
            )
        }

        if (data.candidates?.[0]?.finishReason !== 'STOP') {
            logger.warn(
                `Google AI: incomplete response - finishReason=${data.candidates?.[0]?.finishReason}, tokens=${data.usageMetadata?.totalTokenCount}`
            )
        }

        if (
            !data.candidates
            || !data.candidates[0]
            || !data.candidates[0].content
            || !data.candidates[0].content.parts
            || !data.candidates[0].content.parts[0]
        ) {
            throw new Error(
                'Unexpected response format from Google AI API'
            )
        }

        const parts = data.candidates[0].content.parts
        const content = parts
            .map((part: {text?: string}) => part.text || '')
            .join('')

        if (!content || content.trim().length === 0) {
            throw new Error(
                'Failed to generate insight content from Google AI'
            )
        }

        return { content }
    }
}