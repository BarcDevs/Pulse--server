type GuardrailTotals = {
    passed: number
    failed: number
}

type GuardrailRuleCount = {
    check_type: string
    rule: string
    count: number
}

// The chat service's answer, passed through as is. Anonymous counts only
export type GuardrailStats = {
    since: string
    user_text: GuardrailTotals
    reply: GuardrailTotals
    fallback_reply: GuardrailTotals
    rules: GuardrailRuleCount[]
    // Replies that passed, by suspicion score (0 to 3)
    passed_reply_suspicion: { score: number, count: number }[]
}
