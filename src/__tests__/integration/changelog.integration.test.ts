import {
    getUnseen,
    markSeen,
    syncChangelog
} from '../../services/changelogService'
import Prisma from '../../utils/prismaClient'

const item = (text: string) => ({
    he: `${text} he`,
    en: `${text} en`
})

const makeUser = (createdAt?: Date) => Prisma.user.create({
    data: {
        createdAt,
        firstName: 'Changelog',
        lastName: 'Tester',
        username: 'changelog-user',
        email: 'changelog-user@test.com',
        password: 'x'
    }
})

// An older account, so every entry counts as published after it
const userWithEntries = async () => {
    const user = await makeUser(new Date(Date.now() - 60_000))
    await syncChangelog([
        { version: '1.48.0', items: [item('b1'), item('b2')] },
        { version: '1.47.0', items: [item('a')] },
        { version: '1.10.0', items: [item('old')] }
    ])

    return user
}

describe('Changelog — Integration', () => {
    it('shows every unseen entry up to the client version, newest first', async () => {
        const user = await userWithEntries()

        const entries = await getUnseen(user.id, '1.47.5')

        expect(entries.map(({ version }) => version)).toEqual(['1.47.0', '1.10.0'])
        expect(entries[0].items).toEqual([item('a')])
    })

    it('hides entries up to the version the user closed', async () => {
        const user = await userWithEntries()

        await markSeen(user.id, '1.47.0')
        await markSeen(user.id, '1.10.0')

        const entries = await getUnseen(user.id, '1.48.0')
        expect(entries.map(({ version }) => version)).toEqual(['1.48.0'])
        expect(entries[0].items).toEqual([item('b1'), item('b2')])
    })

    it('never shows entries published before the account was made', async () => {
        await syncChangelog([{ version: '1.47.0', items: [item('a')] }])
        const user = await makeUser()

        expect(await getUnseen(user.id, '1.47.0')).toEqual([])
    })

    it('makes the table match the file on each sync', async () => {
        await syncChangelog([
            { version: '1.47.0', items: [item('a')] },
            { version: '1.48.0', items: [item('b')] }
        ])
        await syncChangelog([{ version: '1.47.0', items: [item('edited')] }])

        const rows = await Prisma.changelogEntry.findMany()
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
            version: '1.47.0',
            sortKey: 1047000,
            itemsEn: ['edited en']
        })
    })

    it('keeps the table when the file is invalid', async () => {
        await syncChangelog([{ version: '1.47.0', items: [item('a')] }])
        await syncChangelog([{ version: 'bad', items: [] }])

        expect(await Prisma.changelogEntry.count()).toBe(1)
    })
})
