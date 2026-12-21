import { extractJsonObject } from '../extractJsonObject'

describe('extractJsonObject', () => {
    const object = '{"a":"b"}'

    it('should return a plain JSON object as is', () => {
        expect(extractJsonObject(object)).toBe(object)
    })

    it('should extract the object from a code fence', () => {
        expect(extractJsonObject(`\`\`\`json\n${object}\n\`\`\``)).toBe(object)
    })

    it('should extract the object from surrounding text', () => {
        expect(extractJsonObject(`Here it is: ${object} Hope it helps.`)).toBe(object)
    })

    it('should keep nested braces', () => {
        const nested = '{"a":{"b":{"c":1}}}'

        expect(extractJsonObject(`x ${nested} y`)).toBe(nested)
    })

    it('should return null when there is no object', () => {
        expect(extractJsonObject('no json here')).toBeNull()
    })
})
