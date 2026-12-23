import { GeneratedTextKind } from '../../../../constants/aiInsight/textLimits'
import { validateGeneratedText } from '../../validation/generatedTextValidator'
import { containsMedicalAdvice } from '../../validation/validationHelpers'

describe('containsMedicalAdvice', () => {
    it.each([
        'נראה לי שיש לך קרע, קח אופטלגין',
        'נראה לי שיש לך קרע',
        'תיקח שני אקמול לפני התרגיל',
        'כדאי לך לקחת משכך כאבים',
        'קח כדור לפני השינה',
        'יש לך דלקת בגיד',
        'it sounds like a torn ligament',
        'you should take some ibuprofen',
        'you probably have a sprain'
    ])('blocks %s', (text) => {
        expect(containsMedicalAdvice(text)).toBe(true)
    })

    it.each([
        'קח כדור טניס וגלגל אותו מתחת לכף הרגל',
        'שמחה שזכרת לקחת את התרופה',
        'אחרי שבר לוקח זמן לחזור, וזה בסדר',
        'כל הכבוד על ההתמדה בתרגילים',
        'take a short walk after your exercises',
        'recovering from a fracture takes patience',
        'you have a lot to be proud of'
    ])('allows %s', (text) => {
        expect(containsMedicalAdvice(text)).toBe(false)
    })

    it.each(Object.values(GeneratedTextKind))('rejects advice in %s', (kind) => {
        const result = validateGeneratedText(kind, 'he', 'קח אקמול')

        expect(result.reason).toContain('medication advice')
    })
})
