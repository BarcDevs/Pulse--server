import { z } from 'zod'

import { activityItemField, scoreField } from '../utils/fields'

export const newCheckInSchema = z.object({
    moodScore: scoreField,
    painLevel: scoreField,
    energyLevel: scoreField.optional(),
    activities: z.array(activityItemField).optional(),
    notes: z.string().max(500).optional()
})

export type NewCheckInType
    = z.infer<typeof newCheckInSchema>
