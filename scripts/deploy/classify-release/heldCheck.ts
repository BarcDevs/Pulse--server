import {
    isCleared,
    type LabelEvent,
    NEEDS_REVIEW
} from './clearance'

export type HeldCheckInput = {
    labels: string[]
    events: LabelEvent[]
    owner: string
    headCommittedAt: string
    // The ship-rules classifier run on the PR, so a PR is held by its content even when nobody
    // labelled it. A classifier error counts as a hold.
    classification: {
        hold: boolean
        reasons: string[]
    }
}

export type HeldCheckResult = {
    pass: boolean
    reason: string
}

// A release PR to main may merge only when it is not held, or the owner cleared it after the head
// commit. Held means the classifier holds it or it carries needs-review. Same clearance rule as the
// deploy gate; there is no deploy tree to compare yet.
export const heldCheck = ({
    labels,
    events,
    owner,
    headCommittedAt,
    classification
}: HeldCheckInput): HeldCheckResult => {
    const labelled = labels.includes(NEEDS_REVIEW)
    if (!labelled && !classification.hold) return {
        pass: true,
        reason: 'not held'
    }
    const cleared = isCleared({
        events,
        owner,
        headCommittedAt,
        prHeadTree: 'pr',
        deployTree: 'pr'
    })
    if (cleared) return {
        pass: true,
        reason: 'held, cleared by the owner'
    }
    const why = [
        ...labelled ? [`carries ${NEEDS_REVIEW}`] : [],
        ...classification.hold ? classification.reasons : []
    ].join('; ')
    return {
        pass: false,
        reason: `held (${why}): ${owner} must add ship-ok or remove ${NEEDS_REVIEW} after the latest commit before this can merge`
    }
}
