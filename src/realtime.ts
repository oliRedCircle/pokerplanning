export type Role = 'voter' | 'observer'
export type Avatar = string

export type Participant = {
    id: string
    name: string
    role: Role
    avatar: Avatar
    hasVoted: boolean
    isMaster: boolean
    value?: string | null
}

export type StateMessage = {
    type: 'state'
    room: string
    selfId: string
    participants: Participant[]
    revealed: boolean
    autoReveal: boolean
    deck: { id: string; name: string; values: string[] }
    decks: { id: string; name: string }[]
    /** Room code to share, only received by the room master */
    code?: string
}

export type ServerError = { code?: 'code-required' | 'bad-code'; message: string }

export type ServerEvent =
    | { type: 'click-user'; senderId: string; targetId: string; emoji: string }
    | { type: 'bubble'; senderId: string; kind: 'speech' | 'thought'; text: string }

export type ClientApi = {
    join(params: { room: string; name: string; role: Role; avatar?: Avatar; code?: string }): void
    vote(value: string): void
    withdraw(): void
    sendBubble(kind: 'speech' | 'thought', text: string): void
    setRole(role: Role): void
    setAvatar(avatar: Avatar): void
    setAutoReveal(v: boolean): void
    setDeck(deckId: string): void
    throwAt(targetId: string, emoji: string): void
    reveal(): void
    hide(): void
    clearAll(): void
    reset(): void
    disconnect(): void
}

type StateListener = (s: StateMessage) => void
type EventListener = (e: ServerEvent) => void

export function createClient(
    wsUrl: string,
    onState: StateListener,
    onEvent: EventListener,
    onError: (e: ServerError) => void = () => { },
    onClose: () => void = () => { }
): ClientApi {
    let ws: WebSocket | null = null

    function send(msg: unknown) {
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
    }

    return {
        join({ room, name, role, avatar, code }) {
            const old = ws
            ws = null
            old?.close()
            const sock = new WebSocket(wsUrl)
            ws = sock
            sock.addEventListener('open', () => {
                send({ type: 'join', room, name, role, avatar, code })
            })
            sock.addEventListener('message', (e) => {
                try {
                    const data = JSON.parse(String(e.data))
                    if (data?.type === 'state') onState(data as StateMessage)
                    else if (data?.type === 'click-user' || data?.type === 'bubble') onEvent(data as ServerEvent)
                    else if (data?.type === 'error') onError({ code: data.code, message: String(data.message || 'Error') })
                } catch { }
            })
            sock.addEventListener('close', () => {
                // Ignore sockets we replaced or closed on purpose
                if (ws === sock) {
                    ws = null
                    onClose()
                }
            })
        },
        vote(value) {
            send({ type: 'vote', value })
        },
        withdraw() {
            send({ type: 'withdraw' })
        },
        sendBubble(kind, text) {
            const t = String(text || '').slice(0, 150)
            send({ type: 'bubble', kind, text: t })
        },
        setRole(role) {
            send({ type: 'set-role', role })
        },
        setAvatar(avatar) {
            send({ type: 'set-avatar', avatar })
        },
        throwAt(targetId, emoji) {
            send({ type: 'click-user', targetId, emoji })
        },
        setAutoReveal(v) {
            send({ type: 'set-auto-reveal', value: v })
        },
        setDeck(deckId) {
            send({ type: 'set-deck', deckId })
        },
        reveal() {
            send({ type: 'reveal' })
        },
        hide() {
            send({ type: 'hide' })
        },
        clearAll() {
            send({ type: 'clear-all' })
        },
        reset() {
            send({ type: 'reset' })
        },
        disconnect() {
            const old = ws
            ws = null
            old?.close()
        }
    }
}
