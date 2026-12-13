import { changelogLimits } from '../constants/changelog'
import { changelogEntries } from '../constants/changelogEntries'
import { errorFactory } from '../errors/factory/ErrorFactory'
import * as changelogModel from '../models/changelogModel'
import type { ChangelogFileEntry } from '../schemas/changelog/changelogEntrySchema'
import { changelogFileSchema } from '../schemas/changelog/changelogEntrySchema'
import logger from '../utils/logger'
import { versionSortKey } from '../utils/versionSortKey'

export type ChangelogEntryView = {
    version: string
    publishedAt: Date
    items: {
        he: string
        en: string
    }[]
}

// A bad entries file is logged and skipped: the table keeps its last good state
export const syncChangelog = async (
    entries: ChangelogFileEntry[] = changelogEntries
): Promise<void> => {
    const parsed = changelogFileSchema.safeParse(entries)

    if (!parsed.success) {
        logger.error('Changelog entries file is invalid, sync skipped', {
            issues: parsed.error.issues
        })

        return
    }

    await changelogModel.replaceAll(parsed.data.map(({
        version,
        items
    }) => ({
        version,
        sortKey: versionSortKey(version),
        itemsHe: items.map(({ he }) => he),
        itemsEn: items.map(({ en }) => en)
    })))
}

// Entries newer than the last one the user closed, published after the account
// was made, and no newer than the client build asking (the server ships first)
export const getUnseen = async (
    userId: string,
    clientVersion: string
): Promise<ChangelogEntryView[]> => {
    const state = await changelogModel.getSeenState(userId)

    if (!state)
        throw errorFactory.generic.notFound('User')

    const rows = await changelogModel.findUnseen({
        afterKey: state.lastSeenChangelogKey ?? -1,
        upToKey: versionSortKey(clientVersion),
        publishedAfter: state.createdAt,
        take: changelogLimits.entriesPerPopup
    })

    return rows.map(({
        version,
        publishedAt,
        itemsHe,
        itemsEn
    }) => ({
        version,
        publishedAt,
        items: itemsHe.map((he, index) => ({
            he,
            en: itemsEn[index]
        }))
    }))
}

export const markSeen = (
    userId: string,
    version: string
) => changelogModel.markSeen(
    userId,
    versionSortKey(version)
)
