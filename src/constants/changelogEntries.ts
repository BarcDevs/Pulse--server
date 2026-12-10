import type { ChangelogFileEntry } from '../schemas/changelog/changelogEntrySchema'

// What's new, one entry per client version with changes users can see.
// Synced into the ChangelogEntry table at server boot: an entry removed here is
// removed from the table. Add an entry after the client `feat` commit has
// bumped package.json, using that version. Newest first.
export const changelogEntries: ChangelogFileEntry[] = [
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
