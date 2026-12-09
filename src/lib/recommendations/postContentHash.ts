import { createHash } from 'node:crypto'

// Identifies the text of a post: title and body, nothing else
export const postContentHash = (title: string, body: string) =>
    createHash('sha256').update(`${title}\n${body}`).digest('hex')
