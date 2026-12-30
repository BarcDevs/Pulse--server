import type {
    LowStateDetectionReason,
    Severity
} from './feedback'
import type { InsightType } from './insight'

type MessageGroup = {
    acknowledge: string[]
    normalize: string[]
    suggest?: string[]
}

export type AppMessages = {
    feedback: Record<
        LowStateDetectionReason,
        Record<Severity, MessageGroup>
    >
    emails: {
        shared: {
            title: string
            otpLabel: string
            heading: string
            expiry: string
            footer: string
        }
        resetPassword: {
            subject: string
            body: string
            html: {
                intro: string
                disclaimer: string
            }
        }
        confirmEmail: {
            subject: string
            body: string
            html: {
                intro: string
                disclaimer: string
            }
        }
        changeEmail: {
            subject: string
            body: string
            html: {
                intro: string
                disclaimer: string
            }
        }
        setPassword: {
            subject: string
            label: string
            heading: string
            body: string
            button: string
            html: {
                intro: string
                disclaimer: string
            }
        }
        deleteAccount: {
            subject: string
            body: string
            html: {
                intro: string
                disclaimer: string
            }
        }
    }
    insights: {
        titles: Record<InsightType, string>
        fallback: Record<InsightType, string>
        hotline: {
            israel: string
            abroad: string
        }
        emotionalLine: {
            israel: string
            abroad: string
        }
    }
    observation: {
        title: string
    }
    activities: Record<string, string>
    progress: {
        fallback: string
    }
}
