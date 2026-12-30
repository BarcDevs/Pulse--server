import { appendHotlineNote } from '../../services/feedback/hotlineNote'

const MESSAGE = 'Support text.'

const note = (
    message: string,
    userLanguage: string,
    timezone: string | null,
    severity = 'high',
    moodScore = 5
) => appendHotlineNote(message, {
    severity,
    moodScore,
    userLanguage,
    timezone
})

describe('appendHotlineNote', () => {
    it('adds the Hebrew Israel note with the ERAN number', () => {
        const result = note(MESSAGE, 'he', 'Asia/Jerusalem')

        expect(result.startsWith(`${MESSAGE}\n\n`)).toBe(true)
        expect(result).toContain('1201')
        expect(result).toContain('101')
        expect(result).toContain('1221')
        expect(result).toContain('100')
        expect(result).not.toContain('findahelpline.com')
    })

    it('adds the Hebrew abroad note for a non-Israeli timezone', () => {
        const result = note(MESSAGE, 'he', 'Europe/Berlin')

        expect(result).toContain('findahelpline.com')
        expect(result).toContain('112')
        expect(result).not.toContain('1201')
    })

    it('adds the English Israel note', () => {
        const result = note(MESSAGE, 'en', 'Asia/Jerusalem')

        expect(result).toContain('ERAN')
        expect(result).toContain('1201')
        expect(result).toContain('Magen David Adom')
    })

    it('adds the English abroad note', () => {
        const result = note(MESSAGE, 'en', 'America/New_York')

        expect(result).toContain('findahelpline.com')
        expect(result).toContain('local emergency number')
        expect(result).not.toContain('1201')
    })

    it('treats a missing timezone as Israel', () => {
        expect(note(MESSAGE, 'he', null)).toContain('1201')
    })

    it('keeps medical and police numbers out of the very low mood line', () => {
        const result = note(MESSAGE, 'he', null, 'medium', 2)

        expect(result).toContain('1201')
        expect(result).not.toContain('1221')
        expect(result).not.toContain('101')
    })

    it('adds nothing for a medium message above a very low mood', () => {
        expect(note(MESSAGE, 'he', null, 'medium', 3)).toBe(MESSAGE)
    })

    it('leaves an empty (silent) message empty', () => {
        expect(note('', 'he', 'Asia/Jerusalem')).toBe('')
    })
})
