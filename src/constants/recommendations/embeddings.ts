import { minuteInMs } from '../time'

// Chosen by the evaluation in docs/EMBEDDING-MODEL-AUDIT.md. dimensions must
// match the vector column of PostEmbedding
export const embeddingConfig = {
    modelId: 'cohere.embed-multilingual-v3',
    region: 'eu-central-1',
    dimensions: 1024,
    timeoutMs: 3000,
    // Bedrock rejects a longer text for this model, even with truncate set
    maxTextLength: 2048,
    // A text up to chunkSize is one vector; a longer one is packed paragraph by
    // paragraph into chunks of at most chunkSize, each opening with chunkOverlap
    // characters from the one before
    chunkSize: 1500,
    chunkOverlap: 200,
    // Posts a check-in's query pulls in by meaning
    candidateLimit: 20
}

export const embeddingSweepConfig = {
    intervalMs: 5 * minuteInMs,
    // Posts read from the database per round
    batchSize: 20
}
