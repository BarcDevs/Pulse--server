export type AIErrorResponse = {
    error?: {
        message?: string
    }
}

export type AIProviderConfig = {
    apiKey: string
    modelId?: string
}

export type GenerateContentInput = {
    prompt: string
    // Override the shared generation limits for one call
    timeoutMs?: number
    maxOutputTokens?: number
}

export type GenerateContentOutput = {
    content: string
}

export abstract class AIProvider {
    protected apiKey: string

    constructor(config: AIProviderConfig) {
        this.apiKey = config.apiKey
    }

    abstract generateContent(
        input: GenerateContentInput
    ): Promise<GenerateContentOutput>

    abstract validateConfiguration(): void
}