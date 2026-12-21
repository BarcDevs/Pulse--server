// The `type` body-parser sets on the error it throws for unparsable JSON
export const BODY_PARSE_FAILED_TYPE = 'entity.parse.failed'

type MalformedJsonBodyError = SyntaxError & {
    type: typeof BODY_PARSE_FAILED_TYPE
}

// The guarded type is narrower than SyntaxError on purpose: SyntaxError is
// structurally an Error, so the false branch would otherwise narrow to never
export const isMalformedJsonBody = (
    err: unknown
): err is MalformedJsonBodyError =>
    err instanceof SyntaxError
    && 'type' in err
    && err.type === BODY_PARSE_FAILED_TYPE
