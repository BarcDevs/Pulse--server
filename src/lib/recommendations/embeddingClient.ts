import {
    BedrockRuntimeClient,
    InvokeModelCommand
} from '@aws-sdk/client-bedrock-runtime'

import { embeddingConfig } from '../../constants/recommendations/embeddings'

export type EmbeddingInputType = 'search_document' | 'search_query'

let sharedClient: BedrockRuntimeClient | undefined

// One attempt only: the sweep retries on its next tick and a check-in falls
// back to word matching
const defaultClient = () => {
    sharedClient ??= new BedrockRuntimeClient({
        region: embeddingConfig.region,
        maxAttempts: 1
    })

    return sharedClient
}

const isVector = (value: unknown) =>
    Array.isArray(value)
    && value.length === embeddingConfig.dimensions
    && value.every((n) => typeof n === 'number')

// Returns one vector per text, in order. Throws on timeout, Bedrock error or an
// unexpected reply. The texts are user content, so nothing here logs them
export const embedTexts = async (
    texts: string[],
    inputType: EmbeddingInputType,
    client: BedrockRuntimeClient = defaultClient()
): Promise<number[][]> => {
    const response = await client.send(
        new InvokeModelCommand({
            modelId: embeddingConfig.modelId,
            contentType: 'application/json',
            body: JSON.stringify({
                texts: texts.map((text) => text.slice(0, embeddingConfig.maxTextLength)),
                input_type: inputType
            })
        }),
        { abortSignal: AbortSignal.timeout(embeddingConfig.timeoutMs) }
    )
    const { embeddings } = JSON.parse(new TextDecoder().decode(response.body)) as {
        embeddings?: unknown
    }

    if (
        !Array.isArray(embeddings)
        || embeddings.length !== texts.length
        || !embeddings.every(isVector)
    ) throw new Error('Unexpected embedding response')

    return embeddings as number[][]
}
