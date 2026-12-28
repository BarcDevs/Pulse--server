import type { InsightType } from '../../../prisma/generated/prisma/enums'
import type { InterventionInsightMetadata } from '../feedback'
import type { InsightDecisionMetadata } from '../insight'

export type AIInsightType = {
    id: string
    userId: string
    checkInId: string
    type: InsightType
    classification: 'baseline' | 'intervention'
    priority: 'normal' | 'elevated' | 'high'
    title: string
    content: string
    metadata: Record<string, unknown> | null
    createdAt: Date
}

export type InsightsStatus = 'pending' | 'ready'

export type CheckInType = {
    id: string
    profileId: string
    checkInDate: Date
    moodScore: number
    painLevel: number
    energyLevel?: number | null
    activities: string[]
    notes?: string | null
    createdAt: Date
    updatedAt?: Date | null
    insights: AIInsightType[]
    insightsStatus?: InsightsStatus
}

export type NewCheckInType = {
    userId: string
    moodScore: number
    painLevel: number
    energyLevel?: number
    activities?: string[]
    notes?: string
}


export type UpdateCheckInType = {
    userId: string
    moodScore?: number
    painLevel?: number
    energyLevel?: number
    activities?: string[]
    notes?: string | null
}

export type CheckInStatsType = {
    totalCheckIns: number
    averageMoodScore: number
    averagePainLevel: number
    averageEnergyLevel: number | null
    topActivities: string[]
    currentStreak: number
    longestStreak: number
}

export type CreateAIInsightInput = {
    userId: string
    checkInId: string
    insightType: InsightType
    title: string
    content: string
    classification?: 'baseline' | 'intervention'
    priority?: 'normal' | 'elevated' | 'high'
    metadata?:
        InsightDecisionMetadata
        | InterventionInsightMetadata
        | null
}