import type { ChangelogFileEntry } from '../schemas/changelog/changelogEntrySchema'

// What's new, one entry per client version with changes users can see.
// Synced into the ChangelogEntry table at server boot: an entry removed here is
// removed from the table. Add an entry after the client `feat` commit has
// bumped package.json, using that version. Newest first.
export const changelogEntries: ChangelogFileEntry[] = [
    {
        version: '1.56.0',
        items: [
            {
                he: 'ההרשמה קצרה יותר: את תנאי השימוש ומדיניות הפרטיות מאשרים בתוך האפליקציה, בחלון אחד.',
                en: 'Signup is shorter: you accept the terms and privacy policy inside the app, in one popup.'
            }
        ]
    },
    {
        version: '1.48.2',
        items: [
            {
                he: 'אפשר לכתוב בפורום פוסטים ותגובות ארוכים, עד 10,000 תווים, עם מונה שמראה כמה נשאר.',
                en: 'Forum posts and replies can now be long, up to 10,000 characters, with a counter showing what is left.'
            },
            {
                he: 'תוקן שדה התגיות: יש רשימת הצעות, ו-Enter מוסיף את התגית שהקלדת.',
                en: 'The tags field is fixed: it suggests tags, and Enter adds the one you typed.'
            }
        ]
    },
    {
        version: '1.47.0',
        items: [
            {
                he: 'מעכשיו החלון הזה יספר לך מה חדש בכל עדכון של Pulse.',
                en: "From now on, this window will tell you what's new in every Pulse update."
            }
        ]
    }
]
