import { buildPromptByType } from '../../lib/aiInsight/prompts/insightsPrompts'
import { buildCheckinSummary } from '../../lib/chat/checkinSummaryBuilder'
import { detectAllObservationTypes } from '../../lib/dailyObservation/observationDetectors'
import { getObservationTemplate } from '../../lib/dailyObservation/observationTemplates'
import { computePeriodMetrics } from '../../lib/progressInsights/metricAggregator'
import { ObservationPromptBuilder } from '../../lib/prompts/ObservationPromptBuilder'
import { ProgressInsightPromptBuilder } from '../../lib/prompts/ProgressInsightPromptBuilder'
import { buildCheckInState } from '../../lib/recommendations/inputModeling'
import type { CheckInType } from '../../types/data/CheckInType'

const day = 24 * 60 * 60 * 1000

// Index 0 is the newest check-in, as the database returns them. `undefined` means energy was not reported.
const checkInsWith = (energy: (number | undefined)[]): CheckInType[] =>
    energy.map((energyLevel, i) => ({
        id: `check-in-${i}`,
        profileId: 'profile-id',
        checkInDate: new Date(Date.UTC(2026, 9, 20) - i * day),
        moodScore: 6,
        painLevel: 4,
        energyLevel,
        activities: [],
        notes: null,
        createdAt: new Date(),
        insights: []
    }))

const insightTypes = [
    'MOOD_DROP_ALERT',
    'MOTIVATIONAL',
    'WEEKLY_SUMMARY'
] as const

describe('energy in AI insight prompts', () => {
    it.each(insightTypes)('%s lists reported energy oldest first', (type) => {
        const prompt = buildPromptByType(
            type,
            checkInsWith([8, undefined, 5]),
            'en'
        )

        expect(prompt).toContain('(only check-ins that reported it, oldest to newest): 5 → 8\n')
    })

    it.each(insightTypes)('%s says nothing about energy data when none was reported', (type) => {
        const prompt = buildPromptByType(
            type,
            checkInsWith([undefined, undefined, undefined]),
            'en'
        )

        expect(prompt).not.toContain('- Energy')
    })
})

describe('energy in the daily observation', () => {
    const types = (energy: (number | undefined)[]): string[] =>
        detectAllObservationTypes(
            checkInsWith(energy).map((c) => ({ ...c, activities: [] }))
        ).map(({ type }) => type)

    it('detects higher energy across the check-ins that reported it', () => {
        expect(types([7, undefined, 7, 7, 7, 7, 4, 4, undefined, 4, 4, 4]))
            .toContain('energy_improvement')
    })

    it('does not treat a missing value as low energy', () => {
        expect(types([7, 7, 7, 7, 7, undefined, undefined, undefined, undefined, undefined]))
            .not.toContain('energy_improvement')
    })

    it('does not fire when energy is not higher', () => {
        expect(types([5, 5, 5, 5, 5, 5, 5, 5, 5, 5]))
            .not.toContain('energy_improvement')
    })

    it('has a template and a prompt hint', () => {
        expect(getObservationTemplate('energy_improvement').icon).toBe('BatteryCharging')
        expect(new ObservationPromptBuilder().build({ type: 'energy_improvement' }, 'en'))
            .toContain('energy levels have been higher')
    })
})

describe('energy in progress insights', () => {
    const prompt = (current: (number | undefined)[], previous: (number | undefined)[]): string =>
        new ProgressInsightPromptBuilder().build(
            {
                current: computePeriodMetrics(checkInsWith(current)),
                previous: computePeriodMetrics(checkInsWith(previous)),
                highlights: { improvements: [], regressions: [] }
            },
            'en'
        )

    it('averages only reported values', () => {
        expect(computePeriodMetrics(checkInsWith([8, undefined, 4])).averageEnergy).toBe(6)
        expect(computePeriodMetrics(checkInsWith([undefined])).averageEnergy).toBeNull()
    })

    it('adds both weeks when reported', () => {
        expect(prompt([8], [4])).toContain('current week 8.0, previous week 4.0.')
    })

    it('leaves out the previous week when it has no energy', () => {
        const text = prompt([8], [undefined])

        expect(text).toContain('current week 8.0.')
        expect(text).not.toContain('previous week 0')
    })

    it('leaves energy out when the current week has none', () => {
        expect(prompt([undefined], [4])).not.toContain('Energy')
    })
})

describe('energy in the chat check-in summary', () => {
    it('includes the average and the latest value', () => {
        const summary = buildCheckinSummary(checkInsWith([8, undefined, 4]), false)

        expect(summary).toContain('Average energy 6.0/10')
        expect(summary).toContain('mood 6/10, pain 4/10, energy 8/10.')
    })

    it('says nothing about energy when none was reported', () => {
        const summary = buildCheckinSummary(checkInsWith([undefined, undefined]), false)

        expect(summary).not.toContain('energy')
        expect(summary).toContain('mood 6/10, pain 4/10.')
    })
})

describe('energy in the recommendation trend', () => {
    const trend = (current?: number, previous?: number): string => {
        const [now, before] = checkInsWith([current, previous])
        return buildCheckInState(now, before).trend
    }

    it('follows energy when both check-ins reported it', () => {
        expect(trend(8, 4)).toBe('improving')
        expect(trend(3, 7)).toBe('declining')
    })

    it('ignores energy when either check-in left it out', () => {
        expect(trend(undefined, 7)).toBe('stable')
        expect(trend(3, undefined)).toBe('stable')
    })
})
