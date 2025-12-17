import { WebSocketServer, WebSocket } from 'ws'
import { randomUUID } from 'node:crypto'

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
    clients: Map<string, Client>
    votes: Map<string, string>
    revealed: boolean
    autoReveal: boolean
}

type ClientMessage =
    | { type: 'join'; room: string; name: string; role: Role; avatar?: Avatar }
    | { type: 'vote'; value: string }
    | { type: 'set-role'; role: Role }
    | { type: 'set-auto-reveal'; value: boolean }
    | { type: 'reveal' }
    | { type: 'clear-all' }
    | { type: 'reset' }
    | { type: 'click-user'; targetId: string; emoji: string }

type ServerParticipant = {
    id: string
    name: string
    role: Role
    avatar: Avatar
    hasVoted: boolean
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
    }
    | { type: 'error'; message: string }
    | { type: 'click-user'; targetId: string; emoji: string }

const rooms = new Map<string, Room>()

function getOrCreateRoom(id: string): Room {
    let room = rooms.get(id)
    if (!room) {
        room = { id, clients: new Map(), votes: new Map(), revealed: false, autoReveal: false }
        rooms.set(id, room)
    }
    return room
}

function broadcast(room: Room) {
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
                value: room.revealed ? room.votes.get(p.id) ?? null : null
            })),
            revealed: room.revealed,
            autoReveal: room.autoReveal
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
        case 'set-auto-reveal': {
            room.autoReveal = !!msg.value
            maybeAutoReveal(room)
            broadcast(room)
            break
        }
        case 'reveal': {
            room.revealed = true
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
                safeSend(c.socket, { type: 'click-user', targetId: msg.targetId, emoji: String(msg.emoji || '') })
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
const server = new WebSocketServer({ port: PORT })

server.on('connection', (socket) => {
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
        const room = getOrCreateRoom(first.room)
        const id = randomUUID()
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
            maybeAutoReveal(room)
            broadcast(room)
            if (room.clients.size === 0) rooms.delete(room.id)
        })
    })
})

// Heartbeat: disconnect clients that do not respond to ping
const HEARTBEAT_MS = 30000
setInterval(() => {
    server.clients?.forEach((ws) => {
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
console.log(`[ws] server listening on ws://localhost:${PORT}`)
