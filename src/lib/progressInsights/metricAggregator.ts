import type { CheckInType } from '../../types/data/CheckInType'

export type PeriodMetrics = {
    averageMood: number
    averagePain: number
    // null when no check-in in the period reported energy
    averageEnergy: number | null
    activityConsistency: number
}

export const computePeriodMetrics = (
    checkIns: Pick<
        CheckInType,
        | 'moodScore'
        | 'painLevel'
        | 'energyLevel'
        | 'activities'
        | 'checkInDate'
    >[]
): PeriodMetrics => {
    if (checkIns.length === 0) {
        return {
            averageMood: 0,
            averagePain: 0,
            averageEnergy: null,
            activityConsistency: 0
        }
    }

    const totalMood = checkIns.reduce(
        (sum, checkIn) => sum + (checkIn.moodScore ?? 0),
        0
    )
    const averageMood = checkIns.length > 0
        ? totalMood / checkIns.length : 0

    const totalPain = checkIns.reduce(
        (sum, checkIn) => sum + (checkIn.painLevel ?? 0),
        0
    )
    const averagePain = checkIns.length > 0
        ? totalPain / checkIns.length : 0

    const energyLevels = checkIns.flatMap(
        checkIn => checkIn.energyLevel == null ? [] : [checkIn.energyLevel]
    )
    const averageEnergy = energyLevels.length > 0
        ? energyLevels.reduce((sum, level) => sum + level, 0) / energyLevels.length
        : null

    const uniqueDays = new Set(
        checkIns.map(c =>
            c.checkInDate.toISOString().split('T')[0]
        )
    )

    const daysWithActivities = new Set(
        checkIns
            .filter(
                c => c.activities && c.activities.length > 0
            )
            .map(c => c.checkInDate.toISOString().split('T')[0])
    ).size

    const activityConsistency =
        daysWithActivities / Math.max(1, uniqueDays.size)

    return {
        averageMood,
        averagePain,
        averageEnergy,
        activityConsistency
    }
}
