import { describe, expect, it } from 'vitest'
import { analyzeVotes } from './stats'
import type { Participant } from './realtime'

const deck = ['0', '1', '2', '3', '5', '8', '?', '☕']
const p = (id: string, value: string | null): Participant => ({
    id,
    name: id,
    role: 'voter',
    avatar: '🙂',
    hasVoted: value !== null,
    isMaster: false,
    value
})

describe('analyzeVotes', () => {
    it('detects consensus', () => {
        const r = analyzeVotes([p('a', '5'), p('b', '5'), p('c', '5')], deck)
        expect(r.consensus).toBe(true)
        expect(r.minIds.size + r.maxIds.size).toBe(0)
    })

    it('needs at least two votes and an actual estimate', () => {
        expect(analyzeVotes([p('a', '5')], deck).consensus).toBe(false)
        expect(analyzeVotes([p('a', '?'), p('b', '?')], deck).consensus).toBe(false)
    })

    it('flags lowest and highest, ignoring special cards', () => {
        const r = analyzeVotes([p('a', '1'), p('b', '3'), p('c', '8'), p('d', '?'), p('e', '8')], deck)
        expect(r.consensus).toBe(false)
        expect([...r.minIds]).toEqual(['a'])
        expect([...r.maxIds].sort()).toEqual(['c', 'e'])
    })

    it('ranks by deck position (T-shirt sizes)', () => {
        const r = analyzeVotes([p('a', 'S'), p('b', 'XL')], ['XS', 'S', 'M', 'L', 'XL'])
        expect([...r.minIds]).toEqual(['a'])
        expect([...r.maxIds]).toEqual(['b'])
    })
})
