import { z } from 'zod'

import { REMINDER_UNSUB_TOKEN_LENGTH } from '../../constants/auth/authRules'

export const unsubscribeRemindersSchema = z.object({
    token: z.string().length(REMINDER_UNSUB_TOKEN_LENGTH)
})

export type UnsubscribeRemindersType =
    z.infer<typeof unsubscribeRemindersSchema>
