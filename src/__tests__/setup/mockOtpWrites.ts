import { prismaMock } from './jestSetup'

// Stands in for the database side of a one-time code: the attempt is counted on
// whichever user the test's find mock returns, and consuming writes one row
export const mockOtpWrites = (find: 'findFirst' | 'findUnique') => {
    prismaMock.user.updateManyAndReturn.mockImplementation((async () => {
        const read = prismaMock.user[find] as unknown as () => Promise<Record<string, unknown> | null>
        const user = await read()
        if (!user) return []

        const attempts = Object.fromEntries(
            Object.entries(user)
                .filter(([key]) => key.endsWith('Attempts'))
                .map(([key, count]) => [key, Number(count) + 1])
        )

        return [{ ...user, ...attempts }]
    }) as never)
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 })
}
