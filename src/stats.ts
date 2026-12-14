import type { Participant } from './realtime'

/** Cards that are not estimates: ignored by consensus and by the min/max badges. */
export const NON_ESTIMATES = new Set(['?', '☕'])

export type VoteAnalysis = {
    consensus: boolean
    minIds: Set<string>
    maxIds: Set<string>
}

/**
 * Analyse revealed votes. Cards are ranked by their position in the deck, which
 * works for numeric decks as well as T-shirt sizes.
 */
export function analyzeVotes(voters: Participant[], deckValues: string[]): VoteAnalysis {
    const voted = voters.filter((v) => v.hasVoted && v.value != null && v.value !== '')
    const result: VoteAnalysis = { consensus: false, minIds: new Set(), maxIds: new Set() }
    if (voted.length === 0) return result

    const first = voted[0].value as string
    result.consensus =
        voted.length >= 2 && !NON_ESTIMATES.has(first) && voted.every((v) => v.value === first)

    const ranked = voted
        .filter((v) => !NON_ESTIMATES.has(v.value as string))
        .map((v) => ({ id: v.id, rank: deckValues.indexOf(v.value as string) }))
        .filter((v) => v.rank >= 0)
    if (ranked.length === 0) return result

    const lo = Math.min(...ranked.map((r) => r.rank))
    const hi = Math.max(...ranked.map((r) => r.rank))
    if (lo === hi) return result // everybody agrees: nothing to highlight
    for (const r of ranked) {
        if (r.rank === lo) result.minIds.add(r.id)
        if (r.rank === hi) result.maxIds.add(r.id)
    }
    return result
}
