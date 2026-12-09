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
    candidateLimit: 20,
    // Search runs as an exact scan, no vector index. Add an HNSW index when
    // findNearestPosts takes more than indexTriggerMs at p95 over a day of
    // check-ins on production (measured from the query's own timing), or the
    // chunk table passes indexTriggerChunks rows, whichever comes first
    indexTriggerMs: 50,
    indexTriggerChunks: 100000
}

export const embeddingSweepConfig = {
    intervalMs: 5 * minuteInMs,
    // Posts read from the database per round
    batchSize: 20
}
