// Elliptical layout axes (semi-major a, semi-minor b) relative to the table center.
// The table is ~600x360 (aTable=300, bTable=180); seats sit outside that ellipse.
export const A_VOTERS = 340
export const B_VOTERS = 220
export const A_OBSERVERS = 420
export const B_OBSERVERS = 300

// Revealed cards form an ellipse with the same aspect ratio as the seats ring,
// so that each card lies on the ray between the table center and its seat
// (i.e. right in front of its owner).
export const A_CARDS = 200
export const B_CARDS = (A_CARDS * B_VOTERS) / A_VOTERS

export const CARD_W = 64

export type Point = { x: number; y: number }

/** Angle (ellipse parameter) of the i-th of n seats; shared by seats and cards. */
export function seatAngle(index: number, count: number): number {
    return (index / Math.max(count, 1)) * Math.PI * 2
}

export function ellipsePoint(index: number, count: number, a: number, b: number): Point {
    const t = seatAngle(index, count)
    return { x: Math.cos(t) * a, y: Math.sin(t) * b }
}

export const CARD_H = 88

/**
 * Shrink revealed cards when the room is crowded so they don't pile on top of each other.
 * Seats are evenly spaced by angle, so spacing is tightest vertically on the left/right
 * sides (where cards are stacked along y) and horizontally at the top/bottom.
 */
export function revealedCardScale(count: number): number {
    if (count <= 1) return 1
    const step = (Math.PI * 2) / count
    const sideSpacing = B_CARDS * step // vertical gap between neighbours at the sides
    const topSpacing = A_CARDS * step // horizontal gap between neighbours at top/bottom
    const scale = Math.min(sideSpacing / (CARD_H + 4), topSpacing / (CARD_W + 4))
    return Math.max(0.45, Math.min(1, scale))
}

export type CardPose = { x: number; y: number; rot: number; scale: number }

/**
 * Pose of a vote card on the table.
 * - hidden: small messy stack in the center (index among the cards on the table)
 * - revealed: on the ellipse, in front of its owner (index among all voters)
 */
export function cardPose(opts: {
    revealed: boolean
    stackIndex: number
    stackCount: number
    voterIndex: number
    voterCount: number
}): CardPose {
    if (opts.revealed) {
        const p = ellipsePoint(opts.voterIndex, opts.voterCount, A_CARDS, B_CARDS)
        return { ...p, rot: 0, scale: revealedCardScale(opts.voterCount) }
    }
    const p = ellipsePoint(opts.stackIndex, opts.stackCount, 12, 12)
    return { ...p, rot: (opts.stackIndex % 8) * 4 - 16, scale: 1 }
}
