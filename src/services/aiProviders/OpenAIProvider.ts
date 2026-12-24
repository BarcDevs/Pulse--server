import {
    aiConfig,
    aiGenerationConfig
} from '../../../config'
import { tracedFetch } from '../../lib/tracing/tracedFetch'
import logger from '../../utils/logger'

import {
    type AIErrorResponse,
    AIProvider,
    type GenerateContentInput,
    type GenerateContentOutput
} from './AIProvider'

export class OpenAIProvider extends AIProvider {
    private readonly modelId = aiConfig.openaiModel

    validateConfiguration(): void {
        if (!this.apiKey) {
            throw new Error(
                'OPENAI_API_KEY is not configured'
            )
        }
    }

    async generateContent(
        input: GenerateContentInput
    ): Promise<GenerateContentOutput> {
        this.validateConfiguration()

        const response = await tracedFetch(
            `${aiConfig.openaiBaseUrl}/chat/completions`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${this.apiKey}`
                },
                body: JSON.stringify({
                    model: this.modelId,
                    messages: [
                        {
                            role: 'user',
                            content: input.prompt
                        }
                    ],
                    max_completion_tokens:
                        aiGenerationConfig.maxOutputTokens
                }),
                signal: AbortSignal.timeout(
                    aiGenerationConfig.timeoutMs
                )
            },
            { name: 'openai generate', isInternal: false }
        )

        if (!response.ok) {
            let errorMsg = 'Unknown error'
            try {
                const errorData = await response.json() as AIErrorResponse
                errorMsg = errorData.error?.message || 'API error'
            } catch {
                // Intentionally suppress JSON parse errors
            }
            logger.error(
                `OpenAI API request failed: ${response.status} - ${errorMsg}`
            )
            throw new Error(
                `Failed to generate content from OpenAI: ${response.status}`
            )
        }

        const data = await response.json() as {
            choices?: Array<{
                message?: { content?: string }
                finish_reason?: string
            }>
            usage?: {
                completion_tokens?: number
                completion_tokens_details?: { reasoning_tokens?: number }
            }
        }

        if (data.choices?.[0]?.finish_reason === 'length') {
            logger.warn(
                `OpenAI: response cut off - finish_reason=length, completion_tokens=${data.usage?.completion_tokens}, reasoning_tokens=${data.usage?.completion_tokens_details?.reasoning_tokens}, max_completion_tokens=${aiGenerationConfig.maxOutputTokens}`
            )
            throw new Error(
                'OpenAI response was cut off at the token limit'
            )
        }

        if (
            !data.choices
            || !data.choices[0]
            || !data.choices[0].message
            || !data.choices[0].message.content
        ) {
            throw new Error(
                'Unexpected response format from OpenAI API'
            )
        }

        const content = data.choices[0].message.content

        if (!content || content.trim().length === 0) {
            throw new Error(
                'Failed to generate insight content from OpenAI'
            )
        }

        return { content }
    }
}