// Chosen by the evaluation in docs/EMBEDDING-MODEL-AUDIT.md. dimensions must
// match the vector column of PostEmbedding
export const embeddingConfig = {
    modelId: 'cohere.embed-multilingual-v3',
    region: 'eu-central-1',
    dimensions: 1024,
    timeoutMs: 3000,
    // Bedrock rejects a longer text for this model, even with truncate set
    maxTextLength: 2048
}
