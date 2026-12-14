export const POST_LIMITS = {
    MAX_TITLE_LENGTH: 200,
    // Characters a reader sees, the number the client shows
    MAX_BODY_LENGTH: 10000,
    // The stored HTML around that text; stays under the 100kb request limit
    MAX_BODY_HTML_LENGTH: 40000,
    MAX_TAGS: 5,
    MAX_TAG_LENGTH: 20
} as const
