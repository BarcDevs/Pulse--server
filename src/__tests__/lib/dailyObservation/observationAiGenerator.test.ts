import { generateObservation } from '../../../lib/dailyObservation/observationAiGenerator'
import { createProvider } from '../../../services/aiProviders/ProviderFactory'

jest.mock('../../../services/aiProviders/ProviderFactory')

describe('generateObservation', () => {
    const payload = {
        observation: 'A steady week of walking',
        supportiveDescription: 'You kept moving on most days this week.',
        icon: 'Activity'
    }
    const validReply = JSON.stringify(payload)
    const generateContent = jest.fn()

    const generate = () =>
        generateObservation({
            type: 'activity_consistency',
            language: 'en'
        })

    beforeEach(() => {
        jest.useFakeTimers()
        generateContent.mockReset()
        jest.mocked(createProvider).mockReturnValue({ generateContent } as never)
    })

    afterEach(() => {
        jest.useRealTimers()
    })

    it('should parse a reply wrapped in a code fence', async () => {
        generateContent.mockResolvedValue({ content: `\`\`\`json\n${validReply}\n\`\`\`` })

        await expect(generate()).resolves.toEqual(payload)
        expect(generateContent).toHaveBeenCalledTimes(1)
    })

    it('should parse a reply with text around the object', async () => {
        generateContent.mockResolvedValue({ content: `Sure! ${validReply} Take care.` })

        await expect(generate()).resolves.toEqual(payload)
    })

    it.each([
        ['has no object', 'no json here'],
        ['has a broken object', '{"observation": }']
    ])('should retry when the first reply %s', async (_, firstReply) => {
        generateContent
            .mockResolvedValueOnce({ content: firstReply })
            .mockResolvedValueOnce({ content: validReply })

        const assertion = expect(generate()).resolves.toEqual(payload)
        await jest.runAllTimersAsync()

        await assertion
        expect(generateContent).toHaveBeenCalledTimes(2)
    })

    it('should throw after all retries when no reply is parseable', async () => {
        generateContent.mockResolvedValue({ content: 'no json here' })

        const assertion = expect(generate()).rejects.toThrow('unexpected response format')
        await jest.runAllTimersAsync()

        await assertion
        expect(generateContent).toHaveBeenCalledTimes(3)
    })

    it.each([
        ['a missing field', { ...payload, icon: undefined }],
        ['a blank field', { ...payload, observation: '   ' }],
        ['a non-string field', { ...payload, supportiveDescription: 5 }]
    ])('should reject %s without retrying', async (_, invalid) => {
        generateContent.mockResolvedValue({ content: JSON.stringify(invalid) })

        await expect(generate()).rejects.toThrow('Missing or empty required string fields')
        expect(generateContent).toHaveBeenCalledTimes(1)
    })

    it('should reject an unknown icon without repeating the raw model value', async () => {
        const rawIcon = 'SecretModelIcon'
        generateContent.mockResolvedValue({ content: JSON.stringify({ ...payload, icon: rawIcon }) })

        const error = await generate().catch((e: Error) => e)

        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe('Invalid icon name')
        expect((error as Error).message).not.toContain(rawIcon)
    })
})
