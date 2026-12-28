import { dayInMs } from '../time'

export const supportReportTopic = 'technical'

export const supportScreenshotField = 'screenshot'

export const supportScreenshotMaxBytes = 2 * 1024 * 1024

export const supportScreenshotMaxFiles = 1

export const supportReportMaxFields = 10

export const supportReportMaxParts = 12

export const supportScreenshotBaseName = 'screenshot'

// Every signature must match the first bytes of the upload at its offset: the
// client's mimetype and filename are never trusted. WebP is `RIFF`, 4 size
// bytes, then `WEBP`
export const supportScreenshotTypes = [
    {
        contentType: 'image/jpeg',
        extension: 'jpg',
        signatures: [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }]
    },
    {
        contentType: 'image/png',
        extension: 'png',
        signatures: [{
            offset: 0,
            bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
        }]
    },
    {
        contentType: 'image/webp',
        extension: 'webp',
        signatures: [
            { offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] },
            { offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] }
        ]
    }
] as const

export const supportDiagnosticsMaxBytes = 32 * 1024

export const supportDiagnosticsMaxEntries = 50

export const supportDiagnosticsMaxStringLength = 300

export const supportDiagnosticsMaxKeyLength = 64

export const supportDiagnosticsFilename = 'diagnostics.json'

export const supportDiagnosticsContentType = 'application/json'

export const supportPagePathMaxLength = 200

export const supportViewportMaxLength = 20

export const supportLocaleMaxLength = 20

export const supportAttachmentRetentionMs = 90 * dayInMs
