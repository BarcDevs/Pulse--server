import type { Prisma } from '../../prisma/generated/prisma/client'

// Runs a write only while the caller's job is current, and resolves false once it
// was superseded. The write must use the client it is given
export type WriteGuard = (
    write: (db?: Prisma.TransactionClient) => Promise<void>
) => Promise<boolean>

export const alwaysWrite: WriteGuard = async (write) => {
    await write()

    return true
}
