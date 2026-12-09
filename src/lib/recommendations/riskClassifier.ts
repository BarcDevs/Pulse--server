import { riskFlagConfig } from '../../constants/recommendations/riskFlag'
import {
    type AIProvider
} from '../../services/aiProviders/AIProvider'
import { GoogleAIProvider } from '../../services/aiProviders/GoogleAIProvider'
import { getApiKeyForProvider } from '../../services/aiProviders/ProviderFactory'
import {
    buildRiskClassifierPrompt,
    type RiskPost
} from '../prompts/riskClassifierPrompt'

const createClassifierProvider = (): AIProvider => new GoogleAIProvider({
    apiKey: getApiKeyForProvider('google'),
    modelId: riskFlagConfig.modelId
})

// The model answers with a JSON object, sometimes inside a code fence
const parseVerdicts = (content: string): Map<string, boolean> => {
    const start = content.indexOf('{')
    const end = content.lastIndexOf('}')

    if (start < 0 || end < start) {
        throw new Error('Risk classifier reply has no JSON object')
    }

    const parsed: unknown = JSON.parse(content.slice(start, end + 1))

    if (!parsed || typeof parsed !== 'object') {
        throw new Error('Risk classifier reply is not an object')
    }

    return new Map(
        Object.entries(parsed).filter(
            (entry): entry is [string, boolean] => typeof entry[1] === 'boolean'
        )
    )
}

// One call for a batch. Returns a verdict per post the model answered for, true
// meaning flagged; a post missing from the reply has no verdict. Throws on a
// provider error, timeout or a reply that is not JSON. The posts are user
// content, so nothing here logs them
export const classifyPosts = async (
    posts: RiskPost[],
    provider: AIProvider = createClassifierProvider()
): Promise<Map<string, boolean>> => {
    const { content } = await provider.generateContent({
        prompt: buildRiskClassifierPrompt(posts),
        timeoutMs: riskFlagConfig.timeoutMs,
        maxOutputTokens: riskFlagConfig.maxOutputTokens
    })

    const verdicts = parseVerdicts(content)

    return new Map(
        posts
            .filter(({ id }) => verdicts.has(id))
            .map(({ id }) => [id, verdicts.get(id) === true])
    )
}
