import { buildCheckinSummary } from '../../lib/chat/checkinSummaryBuilder'

const checkIn = (
    day: string,
    mood: number,
    pain: number,
    activities: string[] = [],
    notes: string | null = null
) => ({
    checkInDate: new Date(`${day}T00:00:00.000Z`),
    moodScore: mood,
    painLevel: pain,
    activities,
    notes
})

const week = [
    checkIn('2026-11-24', 8, 2, ['walking', 'reading'], 'Slept well'),
    checkIn('2026-11-23', 6, 4, ['walking'], 'Rough morning'),
    checkIn('2026-11-22', 4, 6, ['walking', 'reading'], '  ')
]

describe('buildCheckinSummary', () => {
    it('returns null with no check-ins', () => {
        expect(buildCheckinSummary([], true)).toBeNull()
    })

    it('summarizes counts, averages, latest and top activities', () => {
        const summary = buildCheckinSummary(week, false) as string

        expect(summary).toContain('Check-ins in the last 7 days: 3.')
        expect(summary).toContain('Average mood 6.0/10, average pain 4.0/10.')
        expect(summary).toContain('Latest (2026-11-24): mood 8/10, pain 2/10.')
        expect(summary).toContain('Most common activities: walking, reading.')
    })

    it('leaves notes out unless the user shares notes with AI', () => {
        expect(buildCheckinSummary(week, false)).not.toContain('Slept well')
        expect(buildCheckinSummary(week, false)).not.toContain('notes')
    })

    it('includes non-empty notes, newest first, when shared', () => {
        const summary = buildCheckinSummary(week, true) as string

        expect(summary).toContain('2026-11-24: "Slept well"')
        expect(summary).toContain('2026-11-23: "Rough morning"')
        expect(summary.match(/: "/g)).toHaveLength(2)
    })

    it('cuts a long note and keeps at most three notes', () => {
        const many = Array.from({ length: 5 }, (_, i) =>
            checkIn(`2026-11-2${i}`, 5, 5, [], 'x'.repeat(500)))
        const summary = buildCheckinSummary(many, true) as string

        expect(summary.match(/: "/g)).toHaveLength(3)
        expect(summary).not.toContain('x'.repeat(201))
    })
})
