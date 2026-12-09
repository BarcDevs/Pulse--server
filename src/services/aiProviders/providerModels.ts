import { aiConfig } from '../../../config'

import type { ProviderType } from './ProviderFactory'

// Mirrors createProviderByType: the model id each provider type calls
export const getModelIdForProvider = (
    providerType: ProviderType
): string => {
    switch (providerType) {
        case 'openai':
            return aiConfig.openaiModel
        case 'anthropic':
            return aiConfig.anthropicModel
        case 'google-pro':
            return aiConfig.googleModel
        case 'google':
        default:
            return aiConfig.googleFreeModel
    }
}
