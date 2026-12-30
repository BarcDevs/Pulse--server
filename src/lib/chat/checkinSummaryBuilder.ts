import {
    CHECKIN_SUMMARY_MAX_NOTES,
    CHECKIN_SUMMARY_NOTE_MAX_LENGTH,
    CHECKIN_SUMMARY_TOP_ACTIVITIES
} from '../../constants/chat/checkinSummary'
import type { CheckInType } from '../../types/data/CheckInType'
import { computePeriodMetrics } from '../progressInsights/metricAggregator'

type SummaryCheckIn = Pick<
    CheckInType,
    'checkInDate' | 'moodScore' | 'painLevel' | 'energyLevel' | 'activities' | 'notes'
>

const formatDay = (date: Date): string => date.toISOString().slice(0, 10)

const topActivities = (checkIns: SummaryCheckIn[]): string[] => {
    const counts = new Map<string, number>()

    checkIns.flatMap((checkIn) => checkIn.activities).forEach((activity) => {
        counts.set(activity, (counts.get(activity) ?? 0) + 1)
    })

    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, CHECKIN_SUMMARY_TOP_ACTIVITIES)
        .map(([activity]) => activity)
}

const recentNotes = (checkIns: SummaryCheckIn[]): string[] =>
    checkIns
        .filter((checkIn) => checkIn.notes?.trim())
        .slice(0, CHECKIN_SUMMARY_MAX_NOTES)
        .map((checkIn) => {
            const note = (checkIn.notes as string).trim()
                .slice(0, CHECKIN_SUMMARY_NOTE_MAX_LENGTH)

            return `${formatDay(checkIn.checkInDate)}: "${note}"`
        })

// Plain data from the user's own check-ins, newest first, for the chat
// assistant. Notes are included only when the user shares notes with AI.
// Returns null when there is nothing to say.
export const buildCheckinSummary = (
    checkIns: SummaryCheckIn[],
    shareNotesWithAI: boolean
): string | null => {
    if (checkIns.length === 0) return null

    const {
        averageMood,
        averagePain,
        averageEnergy
    } = computePeriodMetrics(checkIns)
    const [latest] = checkIns
    const activities = topActivities(checkIns)
    const notes = shareNotesWithAI ? recentNotes(checkIns) : []

    return [
        `Check-ins in the last 7 days: ${checkIns.length}.`,
        `Average mood ${averageMood.toFixed(1)}/10, `
        + `average pain ${averagePain.toFixed(1)}/10.`,
        ...(averageEnergy == null
            ? []
            : [`Average energy ${averageEnergy.toFixed(1)}/10 (higher is more energy).`]),
        `Latest (${formatDay(latest.checkInDate)}): `
        + `mood ${latest.moodScore}/10, pain ${latest.painLevel}/10`
        + `${latest.energyLevel == null ? '' : `, energy ${latest.energyLevel}/10`}.`,
        ...(activities.length
            ? [`Most common activities: ${activities.join(', ')}.`]
            : []),
        ...(notes.length
            ? ['Recent notes written by the user:', ...notes]
            : [])
    ].join('\n')
}
