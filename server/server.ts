import { WebSocketServer, WebSocket } from 'ws'
import { randomInt, randomUUID } from 'node:crypto'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { DECKS, DEFAULT_DECK_ID, findDeck } from './decks'

type Role = 'voter' | 'observer'
type Avatar = string // emoji or id

type Client = {
    id: string
    name: string
    role: Role
    avatar: Avatar
    socket: WebSocket
    roomId: string
}

type Room = {
    id: string
    code: string
    masterId: string
    deckId: string
    clients: Map<string, Client>
    votes: Map<string, string>
    revealed: boolean
    autoReveal: boolean
}

type ClientMessage =
    | { type: 'join'; room: string; name: string; role: Role; avatar?: Avatar; code?: string }
    | { type: 'vote'; value: string }
    | { type: 'withdraw' }
    | { type: 'bubble'; kind: 'speech' | 'thought'; text: string }
    | { type: 'set-role'; role: Role }
    | { type: 'set-avatar'; avatar: Avatar }
    | { type: 'set-auto-reveal'; value: boolean }
    | { type: 'set-deck'; deckId: string }
    | { type: 'reveal' }
    | { type: 'hide' }
    | { type: 'clear-all' }
    | { type: 'reset' }
    | { type: 'click-user'; targetId: string; emoji: string }

type ServerParticipant = {
    id: string
    name: string
    role: Role
    avatar: Avatar
    hasVoted: boolean
    isMaster: boolean
    value?: string | null
}

type ServerMessage =
    | {
        type: 'state'
        room: string
        selfId: string
        participants: ServerParticipant[]
        revealed: boolean
        autoReveal: boolean
        deck: { id: string; name: string; values: string[] }
        decks: { id: string; name: string }[]
        code?: string // only sent to the room master
    }
    | { type: 'error'; code?: 'code-required' | 'bad-code'; message: string }
    | { type: 'click-user'; senderId: string; targetId: string; emoji: string }
    | { type: 'bubble'; senderId: string; kind: 'speech' | 'thought'; text: string }

const rooms = new Map<string, Room>()

// Unambiguous alphabet (no 0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function generateCode(): string {
    let code = ''
    for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
    return code
}

function normalizeCode(code: unknown): string {
    return String(code ?? '').trim().toUpperCase().replace(/[\s-]/g, '')
}

function createRoom(id: string, masterId: string): Room {
    const room: Room = {
        id,
        code: generateCode(),
        masterId,
        deckId: DEFAULT_DECK_ID,
        clients: new Map(),
        votes: new Map(),
        revealed: false,
        autoReveal: false
    }
    rooms.set(id, room)
    return room
}

function broadcast(room: Room) {
    const deck = findDeck(room.deckId) ?? DECKS[0]
    for (const c of room.clients.values()) {
        const msg: ServerMessage = {
            type: 'state',
            room: room.id,
            selfId: c.id,
            participants: Array.from(room.clients.values()).map((p) => ({
                id: p.id,
                name: p.name,
                role: p.role,
                avatar: p.avatar,
                hasVoted: room.votes.has(p.id),
                isMaster: p.id === room.masterId,
                value: room.revealed ? room.votes.get(p.id) ?? null : null
            })),
            revealed: room.revealed,
            autoReveal: room.autoReveal,
            deck,
            decks: DECKS.map((d) => ({ id: d.id, name: d.name })),
            ...(c.id === room.masterId ? { code: room.code } : {})
        }
        safeSend(c.socket, msg)
    }
}

function safeSend(ws: WebSocket, data: unknown) {
    try {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data))
    } catch { }
}

function handleMessage(room: Room, client: Client, raw: string) {
    let msg: ClientMessage
    try {
        msg = JSON.parse(raw)
    } catch {
        safeSend(client.socket, { type: 'error', message: 'invalid json' })
        return
    }

    switch (msg.type) {
        case 'vote': {
            if (client.role !== 'voter') return
            const deck = findDeck(room.deckId) ?? DECKS[0]
            if (!deck.values.includes(String(msg.value))) return
            room.votes.set(client.id, String(msg.value))
            maybeAutoReveal(room)
            broadcast(room)
            break
        }
        case 'set-role': {
            client.role = msg.role
            if (msg.role === 'observer') room.votes.delete(client.id)
            maybeAutoReveal(room)
            broadcast(room)
            break
        }
        case 'set-avatar': {
            client.avatar = String(msg.avatar || '🙂')
            broadcast(room)
            break
        }
        case 'withdraw': {
            // Remove this client's vote (withdraw the card)
            room.votes.delete(client.id)
            // Do not auto-unreveal; just broadcast current state
            maybeAutoReveal(room)
            broadcast(room)
            break
        }
        case 'set-auto-reveal': {
            room.autoReveal = !!msg.value
            maybeAutoReveal(room)
            broadcast(room)
            break
        }
        case 'set-deck': {
            // Only the room master can change the card deck
            if (client.id !== room.masterId) return
            const deck = findDeck(msg.deckId)
            if (!deck || deck.id === room.deckId) return
            room.deckId = deck.id
            // Previous votes are meaningless with another deck
            room.votes.clear()
            room.revealed = false
            broadcast(room)
            break
        }
        case 'reveal': {
            room.revealed = true
            broadcast(room)
            break
        }
        case 'hide': {
            // Hide revealed values without clearing votes
            room.revealed = false
            broadcast(room)
            break
        }
        case 'clear-all': {
            room.votes.clear()
            room.revealed = false
            broadcast(room)
            break
        }
        case 'reset': {
            room.votes.clear()
            room.revealed = false
            broadcast(room)
            break
        }
        case 'click-user': {
            // Broadcast the targetId; rendering is client-local
            for (const c of room.clients.values()) {
                safeSend(c.socket, {
                    type: 'click-user',
                    senderId: client.id,
                    targetId: String(msg.targetId || ''),
                    emoji: String(msg.emoji || '').slice(0, 16)
                })
            }
            break
        }
        case 'bubble': {
            const text = String(msg.text || '').slice(0, 150)
            const kind = msg.kind === 'thought' ? 'thought' : 'speech'
            for (const c of room.clients.values()) {
                safeSend(c.socket, { type: 'bubble', senderId: client.id, kind, text })
            }
            break
        }
        case 'join':
            // Handled on initial connection; ignore duplicates
            break
    }
}

function maybeAutoReveal(room: Room) {
    if (!room.autoReveal || room.revealed) return
    const voters = Array.from(room.clients.values()).filter((c) => c.role === 'voter')
    if (voters.length === 0) return
    const allVoted = voters.every((v) => room.votes.has(v.id))
    if (allVoted) room.revealed = true
}

const PORT = Number(process.env.PORT || 5174)

// Serve built static files (dist) and attach WS on the same port
// __dirname is not available in ESM; derive from import.meta.url
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distRoot = path.resolve(__dirname, '../dist')
const httpServer = http.createServer((req, res) => {
    try {
        const urlPath = (req.url || '/').split('?')[0]
        if (urlPath === '/api/rooms') {
            const list = Array.from(rooms.values()).map((r) => ({ id: r.id, count: r.clients.size }))
            const body = JSON.stringify(list)
            res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' })
            res.end(body)
            return
        }
        let filePath = path.join(distRoot, urlPath === '/' ? '/index.html' : urlPath)
        // Prevent directory traversal
        if (!filePath.startsWith(distRoot)) filePath = path.join(distRoot, '/index.html')

        const ext = path.extname(filePath).toLowerCase()
        const type =
            ext === '.html' ? 'text/html' :
                ext === '.js' ? 'application/javascript' :
                    ext === '.css' ? 'text/css' :
                        ext === '.svg' ? 'image/svg+xml' :
                            ext === '.json' ? 'application/json' :
                                'application/octet-stream'

        fs.stat(filePath, (err, stat) => {
            // SPA fallback: serve index.html for unknown routes
            if (err || !stat.isFile()) {
                const index = path.join(distRoot, '/index.html')
                fs.readFile(index, (e2, buf) => {
                    if (e2) { res.writeHead(500); res.end('Server error'); return }
                    res.writeHead(200, { 'Content-Type': 'text/html' })
                    res.end(buf)
                })
                return
            }
            fs.readFile(filePath, (e3, buf) => {
                if (e3) { res.writeHead(500); res.end('Server error'); return }
                res.writeHead(200, { 'Content-Type': type })
                res.end(buf)
            })
        })
    } catch {
        res.writeHead(500)
        res.end('Server error')
    }
})

const wss = new WebSocketServer({ server: httpServer })

wss.on('connection', (socket: any) => {
    let client: Client | undefined
        ; (socket as any).isAlive = true
    socket.on('pong', () => {
        ; (socket as any).isAlive = true
    })

    socket.once('message', (data: any) => {
        let first: ClientMessage | undefined
        try {
            first = JSON.parse(String(data))
        } catch { }
        if (!first || first.type !== 'join') {
            safeSend(socket, { type: 'error', message: 'first message must be join' })
            socket.close()
            return
        }
        const roomId = String(first.room || 'demo').trim().slice(0, 40) || 'demo'
        const id = randomUUID()
        const existing = rooms.get(roomId)
        if (existing) {
            const given = normalizeCode(first.code)
            if (!given) {
                safeSend(socket, { type: 'error', code: 'code-required', message: 'This room is protected: enter the room code.' })
                socket.close()
                return
            }
            if (given !== existing.code) {
                safeSend(socket, { type: 'error', code: 'bad-code', message: 'Wrong room code.' })
                socket.close()
                return
            }
        }
        // The creator of a new room becomes its master and receives the room code
        const room = existing ?? createRoom(roomId, id)
        client = {
            id,
            name: first.name?.slice(0, 40) || 'Guest',
            role: first.role || 'voter',
            avatar: first.avatar || '🙂',
            socket,
            roomId: room.id
        }
        room.clients.set(id, client)
        maybeAutoReveal(room)
        broadcast(room)

        socket.on('message', (buf: any) => handleMessage(room, client!, String(buf)))
        socket.on('close', () => {
            room.clients.delete(id)
            room.votes.delete(id)
            if (room.masterId === id) {
                // Hand the master role (and the code) to the longest-present participant
                const next = room.clients.keys().next().value
                if (next) room.masterId = next
            }
            maybeAutoReveal(room)
            broadcast(room)
            if (room.clients.size === 0) rooms.delete(room.id)
        })
    })
})

// Heartbeat: disconnect clients that do not respond to ping
const HEARTBEAT_MS = 30000
setInterval(() => {
    wss.clients?.forEach((ws: any) => {
        const alive = (ws as any).isAlive
        if (!alive) {
            try { ws.terminate() } catch { }
            return
        }
        ; (ws as any).isAlive = false
        try { ws.ping() } catch { }
    })
}, HEARTBEAT_MS)

/* eslint-disable no-console */
httpServer.listen(PORT, () => {
    console.log(`[http+ws] server listening on http://localhost:${PORT}`)
})
