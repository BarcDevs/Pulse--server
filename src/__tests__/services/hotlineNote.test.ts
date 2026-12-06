import { appendHotlineNote } from '../../services/feedback/hotlineNote'

const MESSAGE = 'Support text.'

describe('appendHotlineNote', () => {
    it('adds the Hebrew Israel note with the ERAN number', () => {
        const result = appendHotlineNote(MESSAGE, 'he', 'Asia/Jerusalem')

        expect(result.startsWith(`${MESSAGE}\n\n`)).toBe(true)
        expect(result).toContain('1201')
        expect(result).toContain('101')
        expect(result).toContain('1221')
        expect(result).toContain('100')
        expect(result).not.toContain('findahelpline.com')
    })

    it('adds the Hebrew abroad note for a non-Israeli timezone', () => {
        const result = appendHotlineNote(MESSAGE, 'he', 'Europe/Berlin')

        expect(result).toContain('findahelpline.com')
        expect(result).toContain('112')
        expect(result).not.toContain('1201')
    })

    it('adds the English Israel note', () => {
        const result = appendHotlineNote(MESSAGE, 'en', 'Asia/Jerusalem')

        expect(result).toContain('ERAN')
        expect(result).toContain('1201')
        expect(result).toContain('Magen David Adom')
    })

    it('adds the English abroad note', () => {
        const result = appendHotlineNote(MESSAGE, 'en', 'America/New_York')

        expect(result).toContain('findahelpline.com')
        expect(result).toContain('local emergency number')
        expect(result).not.toContain('1201')
    })

    it('treats a missing timezone as Israel', () => {
        expect(appendHotlineNote(MESSAGE, 'he', null)).toContain('1201')
    })

    it('leaves an empty (silent) message empty', () => {
        expect(appendHotlineNote('', 'he', 'Asia/Jerusalem')).toBe('')
    })
})
