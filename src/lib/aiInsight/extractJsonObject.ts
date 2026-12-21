/** Returns the outermost {...} block of a model reply, which may be fenced or wrapped in text */
export const extractJsonObject = (content: string): string | null =>
    content.match(/\{[\s\S]*}/)?.[0] ?? null
