import { z } from 'zod'

const requiredText = z.string().trim().min(1)

export const aiMessageSchema = z.object({
    acknowledge: requiredText,
    normalize: requiredText,
    suggest: z.string().optional().catch(undefined)
})

export type MessageParts = z.infer<typeof aiMessageSchema>
