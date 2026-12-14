export type Deck = { id: string; name: string; values: string[] }

// Special cards that are not estimates (ignored by min/max badges and consensus)
export const DECKS: Deck[] = [
    { id: 'scrum', name: 'Scrum', values: ['0', '0.5', '1', '2', '3', '5', '8', '13', '20', '?', '☕'] },
    { id: 'fibonacci', name: 'Fibonacci', values: ['0', '1', '2', '3', '5', '8', '13', '21', '34', '55', '89', '?', '☕'] },
    { id: 'tshirt', name: 'T-shirt', values: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '?', '☕'] },
    { id: 'powers', name: 'Powers of 2', values: ['1', '2', '4', '8', '16', '32', '64', '?', '☕'] },
    { id: 'linear', name: 'Linear 1-10', values: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '?', '☕'] }
]

export const DEFAULT_DECK_ID = 'scrum'

export function findDeck(id: string | undefined): Deck | undefined {
    return DECKS.find((d) => d.id === id)
}
