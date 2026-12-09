import { classifyPosts } from '../../../lib/recommendations/riskClassifier'
import type { AIProvider } from '../../../services/aiProviders/AIProvider'

const posts = [
    {
        id: 'a',
        title: 't',
        body: 'b'
    },
    {
        id: 'b',
        title: 't',
        body: 'b'
    }
]

const providerReplying = (content: string) => ({
    generateContent: jest.fn().mockResolvedValue({ content })
}) as unknown as AIProvider

describe('classifyPosts', () => {
    it('reads a JSON reply inside a code fence', async () => {
        const provider = providerReplying('```json\n{"a": true, "b": false}\n```')

        const verdicts = await classifyPosts(posts, provider)

        expect(verdicts).toEqual(new Map([['a', true], ['b', false]]))
    })

    it('leaves out a post the model gave no boolean for', async () => {
        const provider = providerReplying('{"a": true, "b": "maybe", "zzz": true}')

        const verdicts = await classifyPosts(posts, provider)

        expect([...verdicts.keys()]).toEqual(['a'])
    })

    it('passes the call limits to the provider', async () => {
        const provider = providerReplying('{"a": false, "b": false}')

        await classifyPosts(posts, provider)

        expect(provider.generateContent).toHaveBeenCalledWith(
            expect.objectContaining({
                timeoutMs: 10000,
                maxOutputTokens: 1500
            })
        )
    })

    it('throws on a reply that is not JSON', async () => {
        await expect(classifyPosts(posts, providerReplying('I cannot help')))
            .rejects.toThrow()
    })
})
