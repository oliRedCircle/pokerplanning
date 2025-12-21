import { useCallback, useMemo, useState, useRef, useEffect } from 'react'
import { Card } from './components/Card'
import { createClient, Participant, Role, StateMessage, Avatar, ServerEvent } from './realtime'

const DEFAULT_VALUES = [
    '0',
    '0.5',
    '1',
    '2',
    '3',
    '5',
    '8',
    '13',
    '20',
    '?',
    '☕'
]


export function App() {
    const WS_URL =
        (import.meta as any).env.VITE_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`
    const roomRef = useRef<StateMessage | null>(null)
    const onEventRef = useRef<(e: ServerEvent) => void>(() => { })
    const [client] = useState(() =>
        createClient(
            WS_URL,
            (s) => {
                const prev = roomRef.current
                if (prev) {
                    const prevVoters = prev.participants.filter((p) => p.role === 'voter')
                    const prevPile = prevVoters.filter((p) => p.hasVoted)
                    const currVoters = s.participants.filter((p) => p.role === 'voter')
                    const currById = new Map(currVoters.map((p) => [p.id, p]))
                    const n = prevPile.length || 1
                    const rPrev = prev.revealed ? 120 : 12
                    prevPile.forEach((p, idx) => {
                        const curr = currById.get(p.id)
                        if (!curr || !curr.hasVoted) {
                            const angle = (idx / n) * Math.PI * 2
                            const fromX = Math.cos(angle) * rPrev
                            const fromY = Math.sin(angle) * rPrev
                            const fromRot = prev.revealed ? 0 : (idx % 8) * 4 - 16
                            const votersNow = currVoters
                            const vIndex = votersNow.findIndex((q) => q.id === p.id)
                            let toX = 0, toY = 0
                            if (vIndex >= 0 && votersNow.length) {
                                const seatAngle = (vIndex / votersNow.length) * Math.PI * 2
                                toX = Math.cos(seatAngle) * A_VOTERS
                                toY = Math.sin(seatAngle) * B_VOTERS
                            }
                            setReturningCards((rc) => ({
                                ...rc,
                                [p.id]: { fromX, fromY, fromRot, flip: !!prev.revealed, toX, toY, value: p.value }
                            }))
                            setTimeout(() => {
                                setReturningCards((rc) => {
                                    const next = { ...rc }
                                    delete next[p.id]
                                    return next
                                })
                            }, 700)
                        }
                    })
                    // Newly arriving votes: prev.hasVoted=false -> curr.hasVoted=true
                    const prevById = new Map(prevVoters.map((p) => [p.id, p]))
                    currVoters.forEach((p) => {
                        const was = prevById.get(p.id)
                        if (!was || !was.hasVoted) {
                            const vIndex = currVoters.findIndex((q) => q.id === p.id)
                            let fromX = 0, fromY = 0
                            if (vIndex >= 0 && currVoters.length) {
                                const seatAngle = (vIndex / currVoters.length) * Math.PI * 2
                                fromX = Math.cos(seatAngle) * A_VOTERS
                                fromY = Math.sin(seatAngle) * B_VOTERS
                            }
                            const fromRot = 0
                            const fromFlipDeg = 0
                            setArrivingCards((ac) => ({ ...ac, [p.id]: { fromX, fromY, fromRot, fromFlipDeg } }))
                            setTimeout(() => {
                                setArrivingCards((ac) => {
                                    const next = { ...ac }
                                    delete next[p.id]
                                    return next
                                })
                            }, 700)
                        }
                    })
                }
                roomRef.current = s
                setRoomState(s)
            },
            (e: ServerEvent) => {
                // Always use latest handler via ref to avoid stale closures
                onEventRef.current?.(e)
            }
        )
    )

    const [roomState, setRoomState] = useState<StateMessage | null>(null)
    const [returningCards, setReturningCards] = useState<Record<string, { fromX: number; fromY: number; fromRot: number; flip: boolean; toX: number; toY: number; value?: string | null }>>({})
    const [arrivingCards, setArrivingCards] = useState<Record<string, { fromX: number; fromY: number; fromRot: number; fromFlipDeg: number }>>({})
    const [joinParams, setJoinParams] = useState(() => {
        const name = localStorage.getItem('pp.name') || 'Guest'
        const avatar = (localStorage.getItem('pp.avatar') as Avatar) || '🙂'
        const room = localStorage.getItem('pp.room') || 'demo'
        return { room, name, role: 'voter' as Role, avatar }
    })
    const values = useMemo(() => DEFAULT_VALUES, [])
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
    const icon = useMemo(() => (Math.floor(Math.random() * 7) + 1), [])

    const onSelect = useCallback(
        (idx: number) => {
            setSelectedIndex(idx)
            client.vote(values[idx])
        },
        [client, values]
    )
    const onClear = useCallback(() => {
        setSelectedIndex(null)
        client.withdraw()
    }, [client])

    const joined = !!roomState
    const participants: Participant[] = roomState?.participants ?? []
    const voters = participants.filter((p) => p.role === 'voter')
    const observers = participants.filter((p) => p.role === 'observer')

    // Elliptical layout axes (semi-major a, semi-minor b) relative to table center
    // Table is ~600x360 (aTable=300, bTable=180). Place seats outside that ellipse.
    const A_VOTERS = 340
    const B_VOTERS = 220
    const A_OBSERVERS = 420
    const B_OBSERVERS = 300

    const votedCount = voters.filter((v) => v.hasVoted).length
    const votePct = voters.length ? Math.round((votedCount / voters.length) * 100) : 0

    const [hoveredId, setHoveredId] = useState<string | null>(null)
    type Proj = { id: string; emoji: string; x0: number; y0: number; xm: number; ym: number; x1: number; y1: number; theta1: number; theta2: number; fallRot: number }
    const [projectiles, setProjectiles] = useState<Proj[]>([])
    type BubbleKind = 'speech' | 'thought'
    type Bubble = { id: string; kind: BubbleKind; text: string }
    const [bubbles, setBubbles] = useState<Record<string, Bubble>>({})
    const [bubbleText, setBubbleText] = useState<string>('')
    type Theme = 'sparkles' | 'love' | 'fun' | 'office' | 'nature' | 'party' | 'food' | 'sports'
    const [projTheme, setProjTheme] = useState<Theme>('sparkles')
    const THEME_SETS: Record<Theme, string[]> = {
        sparkles: ['✨', '💫', '⭐', '🌟', '⚡', '🌠'],
        love: ['❤️', '💖', '💘', '💗', '💝', '💕'],
        fun: ['🎯', '🪄', '🎈', '🛸', '🍕', '🧸', '🎉'],
        office: ['📌', '📎', '📄', '✏️', '📊', '📐'],
        nature: ['🌿', '🌸', '🍃', '🌼', '🍀', '🌞'],
        party: ['🎉', '🎊', '🎆', '🎇', '🪅', '🪩'],
        food: ['🍕', '🍔', '🍟', '🍩', '🍪', '🍎'],
        sports: ['⚽', '🏀', '🏈', '🎾', '🏓', '🥏']
    }
    // Projectiles always render with the sender's theme (no viewer override)
    const emojiFromTheme = useCallback((t: Theme) => {
        const arr = THEME_SETS[t]
        return arr[Math.floor(Math.random() * arr.length)]
    }, [])
    const deg = (r: number) => (r * 180) / Math.PI
    const launchAt = useCallback((x1: number, y1: number, forcedEmoji?: string) => {
        const fromLeft = Math.random() < 0.5
        const x0 = fromLeft ? -620 : 620
        const y0 = Math.floor(Math.random() * 240 - 120)
        // Mid point for a nice arc
        const xm = (x0 + x1) / 2 + Math.floor(Math.random() * 80 * (fromLeft ? -1 : 1))
        const ym = Math.min(y0, y1) - 120
        const theta1 = deg(Math.atan2(ym - y0, xm - x0))
        const theta2 = deg(Math.atan2(y1 - ym, x1 - xm))
        const fallRot = Math.floor(Math.random() * 180 - 90)
        const id = Math.random().toString(36).slice(2)
        const emoji = forcedEmoji ?? emojiFromTheme(projTheme)
        const p: Proj = { id, emoji, x0, y0, xm, ym, x1, y1, theta1, theta2, fallRot }
        setProjectiles((arr) => [...arr, p])
        setTimeout(() => setProjectiles((arr) => arr.filter((q) => q.id !== id)), 3200)
    }, [emojiFromTheme, projTheme])



    const coordFor = useCallback((id: string): { x: number; y: number } | null => {
        const room = roomRef.current
        const parts = room?.participants || []
        const vs = parts.filter((p: Participant) => p.role === 'voter')
        const os = parts.filter((p: Participant) => p.role === 'observer')
        const vIndex = vs.findIndex((p: Participant) => p.id === id)
        if (vIndex >= 0 && vs.length) {
            const angle = (vIndex / vs.length) * Math.PI * 2
            return { x: Math.cos(angle) * A_VOTERS, y: Math.sin(angle) * B_VOTERS }
        }
        const oIndex = os.findIndex((p: Participant) => p.id === id)
        if (oIndex >= 0 && os.length) {
            const angle = (oIndex / os.length) * Math.PI * 2
            return { x: Math.cos(angle) * A_OBSERVERS, y: Math.sin(angle) * B_OBSERVERS }
        }
        return null
    }, [])

    // Sync click-user handler to latest callbacks
    useEffect(() => {
        onEventRef.current = (e: ServerEvent) => {
            if (e.type !== 'click-user') return
            const pos = coordFor(e.targetId)
            if (!pos) return
            launchAt(pos.x, pos.y, e.emoji)
        }
    }, [coordFor, launchAt])

    // Bubble events: show near sender's avatar for a few seconds
    useEffect(() => {
        const handler = (e: ServerEvent) => {
            if (e.type !== 'bubble') return
            const id = Math.random().toString(36).slice(2)
            setBubbles((prev) => ({ ...prev, [e.senderId]: { id, kind: e.kind as BubbleKind, text: e.text } }))
            setTimeout(() => {
                setBubbles((prev) => {
                    const cur = prev[e.senderId]
                    if (!cur || cur.id !== id) return prev
                    const next = { ...prev }
                    delete next[e.senderId]
                    return next
                })
            }, 7000)
        }
        const prev = onEventRef.current
        onEventRef.current = (ev: ServerEvent) => {
            // route both click-user and bubble
            if (ev.type === 'click-user') {
                const pos = coordFor(ev.targetId)
                if (pos) launchAt(pos.x, pos.y, ev.emoji)
                return
            }
            handler(ev)
        }
        return () => { onEventRef.current = prev }
    }, [coordFor, launchAt])

    // Persist name, avatar, room as user changes them on join screen
    useEffect(() => { localStorage.setItem('pp.name', joinParams.name) }, [joinParams.name])
    useEffect(() => { localStorage.setItem('pp.avatar', joinParams.avatar) }, [joinParams.avatar])
    useEffect(() => { localStorage.setItem('pp.room', joinParams.room) }, [joinParams.room])

    // Active rooms list from server, fallback to recent-history in localStorage
    const [activeRooms, setActiveRooms] = useState<{ id: string; count: number }[]>([])
    useEffect(() => {
        if (joined) return
        let alive = true
        async function load() {
            try {
                const res = await fetch('/api/rooms', { cache: 'no-store' })
                if (!res.ok) throw new Error('http')
                const data = (await res.json()) as { id: string; count: number }[]
                if (alive) setActiveRooms(data)
            } catch {
                // Fallback to recent rooms from localStorage
                const rec = JSON.parse(localStorage.getItem('pp.recentRooms') || '[]') as string[]
                if (alive) setActiveRooms(rec.map((id) => ({ id, count: 0 })))
            }
        }
        load()
        const t = setInterval(load, 5000)
        return () => { alive = false; clearInterval(t) }
    }, [joined])

    // Also refresh active rooms on the poker page (when joined)
    useEffect(() => {
        if (!joined) return
        let alive = true
        async function load() {
            try {
                const res = await fetch('/api/rooms', { cache: 'no-store' })
                if (!res.ok) throw new Error('http')
                const data = (await res.json()) as { id: string; count: number }[]
                if (alive) setActiveRooms(data)
            } catch {
                // Do not overwrite with fallback while joined; keep last known list
            }
        }
        // Immediate refresh when page opens
        load()
        // Gentle polling while joined
        const t = setInterval(load, 15000)
        return () => { alive = false; clearInterval(t) }
    }, [joined])

    // Track recent rooms locally for quick-join fallback
    useEffect(() => {
        const id = roomState?.room
        if (!id) return
        try {
            const arr = JSON.parse(localStorage.getItem('pp.recentRooms') || '[]') as string[]
            const set = new Set(arr)
            set.delete(id)
            const next = [id, ...Array.from(set)].slice(0, 10)
            localStorage.setItem('pp.recentRooms', JSON.stringify(next))
        } catch { }
    }, [roomState?.room])

    const join = useCallback(
        (e: React.FormEvent) => {
            e.preventDefault()
            client.join(joinParams)
        },
        [client, joinParams]
    )

    const reveal = useCallback(() => client.reveal(), [client])
    const hide = useCallback(() => client.hide(), [client])
    const toggleReveal = useCallback(() => {
        const isRevealed = !!roomRef.current?.revealed
        if (isRevealed) {
            hide()
        } else {
            if (votedCount > 0) reveal()
        }
    }, [hide, reveal, votedCount])
    const clearAll = useCallback(() => client.clearAll(), [client])
    const setRole = useCallback((role: Role) => client.setRole(role), [client])
    const toggleAutoReveal = useCallback((v: boolean) => client.setAutoReveal(v), [client])

    if (!joined) {
        return (
            <div className="container">
                <header className="header">
                    <h1><img src={`../assets/icon${icon}.png`} style={{
                        float: 'left',
                        width: '32px',
                        height: '32px',
                        marginRight: '6px'
                    }} /> Planning Poker</h1>
                </header>
                <form className="join" onSubmit={join}>
                    {/* Username first */}
                    <input
                        aria-label="Your name"
                        value={joinParams.name}
                        onChange={(e) => setJoinParams({ ...joinParams, name: e.target.value })}
                        placeholder="Name"
                    />
                    <div aria-label="Choose avatar" role="listbox" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {['🙂', '😎', '🤖', '🐱', '🐶', '🦊', '🐼', '🐵', '🦄', '🐸', '🐯', '🐹', '🐰', '🐨', '🐷', '🐮', '🐔', '🐙', '🐝', '🦉', '🦋', '🐢'].map((av) => (
                            <button
                                key={av}
                                type="button"
                                className={`avatar${joinParams.avatar === av ? ' selected' : ''}`}
                                onClick={() => setJoinParams({ ...joinParams, avatar: av as Avatar })}
                                aria-label={`Avatar ${av}`}
                                aria-selected={joinParams.avatar === av}
                            >
                                {av}
                            </button>
                        ))}
                    </div>
                    {/* Active rooms quick-join */}
                    {!!activeRooms.length && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {activeRooms.map((r) => (
                                <button
                                    key={r.id}
                                    type="button"
                                    className="clear"
                                    onClick={() => {
                                        const params = { ...joinParams, room: r.id }
                                        setJoinParams(params)
                                        client.join(params)
                                    }}
                                    title={`${r.count || 0} active`}
                                >
                                    {r.id}
                                </button>
                            ))}
                        </div>
                    )}
                    {/* Room name */}
                    <input
                        aria-label="Room name"
                        value={joinParams.room}
                        onChange={(e) => setJoinParams({ ...joinParams, room: e.target.value })}
                        placeholder="Room"
                    />
                    <label>
                        <input
                            type="checkbox"
                            checked={joinParams.role === 'observer'}
                            onChange={(e) =>
                                setJoinParams({ ...joinParams, role: e.target.checked ? 'observer' : 'voter' })
                            }
                        />
                        Join as observer
                    </label>
                    <button type="submit">Join</button>
                </form>
            </div>
        )
    }

    return (
        <div className="container">
            <header className="header">
                <h1><img src={`../assets/icon${icon}.png`} style={{
                    float: 'left',
                    width: '32px',
                    height: '32px',
                    marginRight: '6px'
                }} /> Planning Poker</h1>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="clear" onClick={onClear} aria-label="Clear selection">
                        Unvote
                    </button>
                    <button
                        className="clear"
                        onClick={toggleReveal}
                        aria-label={roomState?.revealed ? 'Hide votes' : 'Reveal votes'}
                        disabled={!roomState?.revealed && votedCount === 0}
                    >
                        {roomState?.revealed ? 'Hide' : 'Reveal'}
                    </button>
                    <button className="clear" onClick={clearAll} aria-label="Clear all votes">
                        Clear votes
                    </button>
                </div>
            </header>

            <section className="table-wrap">
                <div className="table" role="img" aria-label="Poker table" />
                {/* Seats (voters) around the table on an ellipse */}
                {voters.map((p, i) => {
                    const angle = (i / voters.length) * Math.PI * 2
                    const x = Math.cos(angle) * A_VOTERS
                    const y = Math.sin(angle) * B_VOTERS
                    return (
                        <div
                            key={p.id}
                            className={`seat${p.hasVoted ? ' voted' : ''}${hoveredId === p.id ? ' highlight' : ''}`}
                            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
                            onMouseEnter={() => setHoveredId(p.id)}
                            onMouseLeave={() => setHoveredId((h) => (h === p.id ? null : h))}
                        >
                            <div
                                className="avatar-bubble"
                                title={p.name}
                                aria-label={`${p.name} ${p.role}`}
                                onClick={() => client.throwAt(p.id, emojiFromTheme(projTheme))}
                            >
                                <span>{p.avatar}</span>
                            </div>
                            {bubbles[p.id] && (
                                <Bubble
                                    kind={bubbles[p.id].kind}
                                    text={bubbles[p.id].text}
                                    angle={angle}
                                    axisA={A_VOTERS}
                                    axisB={B_VOTERS}
                                />
                            )}
                            <div className="seat-name">{p.name}</div>
                        </div>
                    )
                })}

                {/* Observers outer ring (ellipse) */}
                {observers.map((p, i) => {
                    const angle = (i / observers.length) * Math.PI * 2
                    const x = Math.cos(angle) * A_OBSERVERS
                    const y = Math.sin(angle) * B_OBSERVERS
                    return (
                        <div
                            key={p.id}
                            className={`observer${hoveredId === p.id ? ' highlight' : ''}`}
                            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
                            onMouseEnter={() => setHoveredId(p.id)}
                            onMouseLeave={() => setHoveredId((h) => (h === p.id ? null : h))}
                        >
                            <div className="avatar-bubble small" title={p.name}>
                                <span>{p.avatar}</span>
                            </div>
                            {bubbles[p.id] && (
                                <Bubble
                                    kind={bubbles[p.id].kind}
                                    text={bubbles[p.id].text}
                                    angle={angle}
                                    axisA={A_OBSERVERS}
                                    axisB={B_OBSERVERS}
                                />
                            )}
                        </div>
                    )
                })}

                {/* Center pile and donut */}
                <CenterDonut values={roomState?.revealed ? voters.map((v) => v.value ?? '') : []} pct={votePct} revealed={!!roomState?.revealed} />

                <div className="pile">
                    {voters
                        .filter((v) => v.hasVoted)
                        .map((v, idx, arr) => {
                            const n = arr.length || 1
                            const angle = (idx / n) * Math.PI * 2
                            const r = roomState?.revealed ? 120 : 12
                            const x = Math.cos(angle) * r
                            const y = Math.sin(angle) * r
                            const rot = roomState?.revealed ? 0 : (idx % 8) * 4 - 16
                            const flip = roomState?.revealed ? ' rotateY(180deg)' : ''
                            return (
                                <div
                                    key={v.id}
                                    className={`pile-card${arrivingCards[v.id] ? ' arriving' : ''}${hoveredId === v.id ? ' highlight' : ''}`}
                                    style={{
                                        transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rot}deg)${flip}`,
                                        ...(arrivingCards[v.id]
                                            ? {
                                                ['--from-x']: `${arrivingCards[v.id].fromX}px`,
                                                ['--from-y']: `${arrivingCards[v.id].fromY}px`,
                                                ['--from-rot']: `${arrivingCards[v.id].fromRot}deg`,
                                                ['--from-flip-deg']: `${arrivingCards[v.id].fromFlipDeg}deg`
                                            }
                                            : {})
                                    } as unknown as React.CSSProperties}
                                    onMouseEnter={() => setHoveredId(v.id)}
                                    onMouseLeave={() => setHoveredId((h) => (h === v.id ? null : h))}
                                >
                                    <div className="card-face card-back">PP</div>
                                    <div className="card-face card-front">{v.value}</div>
                                </div>
                            )
                        })}
                    {Object.entries(returningCards).map(([id, info]) => (
                        <div
                            key={id}
                            className={`pile-card returning${hoveredId === id ? ' highlight' : ''}`}
                            style={{
                                transform: `translate(-50%, -50%) translate(${info.fromX}px, ${info.fromY}px) rotate(${info.fromRot}deg)${info.flip ? ' rotateY(180deg)' : ''}`,
                                ['--to-x']: `${info.toX}px`,
                                ['--to-y']: `${info.toY}px`
                            } as unknown as React.CSSProperties}
                            onMouseEnter={() => setHoveredId(id)}
                            onMouseLeave={() => setHoveredId((h) => (h === id ? null : h))}
                        >
                            <div className="card-face card-back">PP</div>
                            <div className="card-face card-front">{info.value}</div>
                        </div>
                    ))}
                </div>

                {/* Projectile overlay */}
                <div className="projectiles">
                    {projectiles.map((p) => (
                        <div
                            key={p.id}
                            className="projectile emoji"
                            style={
                                {
                                    transform: 'translate(-50%, -50%)',
                                    ['--x0']: `${p.x0}px`,
                                    ['--y0']: `${p.y0}px`,
                                    ['--xm']: `${p.xm}px`,
                                    ['--ym']: `${p.ym}px`,
                                    ['--x1']: `${p.x1}px`,
                                    ['--y1']: `${p.y1}px`,
                                    ['--theta1']: `${p.theta1}deg`,
                                    ['--theta2']: `${p.theta2}deg`,
                                    ['--fallRot']: `${p.fallRot}deg`
                                } as unknown as React.CSSProperties
                            }
                        >
                            <span className="emoji-glyph" aria-hidden>{p.emoji}</span>
                        </div>
                    ))}
                </div>
            </section>

            {/* Value selector */}
            <div className="selector" role="listbox" aria-label="Choose your card">
                {values.map((label, idx) => (
                    <Card
                        key={label + idx}
                        label={label}
                        index={idx}
                        selected={selectedIndex === idx}
                        focused={false}
                        onSelect={() => onSelect(idx)}
                    />
                ))}
            </div>

            {/* Bubble input */}
            <div className="bubble-input">
                <textarea
                    maxLength={150}
                    value={bubbleText}
                    onChange={(e) => setBubbleText(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault()
                            const t = bubbleText.trim()
                            if (!t) return
                            if (e.shiftKey) client.sendBubble('thought', t)
                            else client.sendBubble('speech', t)
                            setBubbleText('')
                        }
                    }}
                    placeholder="Say something (max 150 chars)"
                    aria-label="Message"
                />
                <div className="bubble-actions">
                    <span className="char-count">{150 - bubbleText.length}</span>
                    <button
                        className="clear"
                        onClick={() => { const t = bubbleText.trim(); if (t) { client.sendBubble('speech', t); setBubbleText('') } }}
                        disabled={!bubbleText.trim()}
                    >
                        Speak
                    </button>
                    <button
                        className="clear"
                        onClick={() => { const t = bubbleText.trim(); if (t) { client.sendBubble('thought', t); setBubbleText('') } }}
                        disabled={!bubbleText.trim()}
                    >
                        Think
                    </button>
                </div>
            </div>

            <aside className="footer" aria-live="polite">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        Room
                        <select
                            className="footer-select"
                            value={roomState?.room || ''}
                            onChange={(e) => {
                                const nextRoom = e.target.value
                                const params = { ...joinParams, room: nextRoom }
                                setJoinParams(params)
                                client.disconnect()
                                client.join(params)
                            }}
                        >
                            {[roomState?.room, ...activeRooms.map((r) => r.id)].filter(Boolean).filter((v, i, a) => a.indexOf(v!) === i).map((id) => (
                                <option key={id} value={id!}>{id}</option>
                            ))}
                        </select>
                    </label>
                    <span>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'space-between' }}>
                            Avatar
                            <select
                                className="footer-select avatar-select"
                                value={joinParams.avatar}
                                onChange={(e) => {
                                    const av = e.target.value as Avatar
                                    setJoinParams((jp) => ({ ...jp, avatar: av }))
                                    client.setAvatar(av)
                                }}
                            >
                                {['🙂', '😎', '🤖', '🐱', '🐶', '🦊', '🐼', '🐵', '🦄', '🐸', '🐯', '🐹', '🐰', '🐨', '🐷', '🐮', '🐔', '🐙', '🐝', '🦉', '🦋', '🐢'].map((av) => (
                                    <option key={av} value={av}>{av}</option>
                                ))}
                            </select>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <input type="checkbox" onChange={(e) => setRole(e.target.checked ? 'observer' : 'voter')} />
                            Observer
                        </label>
                    </span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <input type="checkbox" checked={!!roomState?.autoReveal} onChange={(e) => toggleAutoReveal(e.target.checked)} />
                        Auto reveal
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        Projectile theme
                        <select
                            className="footer-select"
                            value={projTheme}
                            onChange={(e) => setProjTheme(e.target.value as Theme)}
                        >
                            {(['sparkles', 'love', 'fun', 'office', 'nature', 'party', 'food', 'sports'] as Theme[]).map((t) => (
                                <option key={t} value={t}>
                                    {THEME_SETS[t][0]} {t.charAt(0).toUpperCase() + t.slice(1)}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            </aside>
        </div>
    )
}

function CenterDonut({ pct, revealed, values }: { pct: number; revealed: boolean; values: (string | null | undefined)[] }) {
    // If revealed, show distribution donut; else progress donut
    if (!revealed) {
        const stroke = 14
        const r = 48
        const c = 2 * Math.PI * r
        const dash = (pct / 100) * c
        return (
            <svg className="donut" width={140} height={140} viewBox="0 0 140 140" aria-label={`Voted ${pct}%`}>
                <circle cx="70" cy="70" r={r} fill="none" stroke="#1f2937" strokeWidth={stroke} />
                <circle cx="70" cy="70" r={r} fill="none" stroke="#60a5fa" strokeWidth={stroke} strokeDasharray={`${dash} ${c - dash}`} transform="rotate(-90 70 70)" />
                <text x="50%" y="50%" dominantBaseline="middle" textAnchor="middle" fill="#e5e7eb" fontSize="18" fontWeight={700}>
                    {pct}%
                </text>
            </svg>
        )
    }

    // Distribution + average
    const counts = new Map<string, number>()
    for (const v of values) {
        if (!v) continue
        counts.set(v, (counts.get(v) || 0) + 1)
    }
    const total = Array.from(counts.values()).reduce((a, b) => a + b, 0) || 1
    const nums = values
        .map((v) => (v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : null))
        .filter((v): v is number => v !== null)
    const avg = nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length) : null
    const colors = ['#60a5fa', '#f472b6', '#34d399', '#f59e0b', '#a78bfa', '#f87171', '#22d3ee']
    let acc = 0
    const arcs: JSX.Element[] = []
    const r = 48
    const stroke = 14
    const c = 2 * Math.PI * r
    let i = 0
    for (const [key, val] of counts.entries()) {
        const frac = val / total
        const dash = frac * c
        arcs.push(
            <circle key={key} cx="70" cy="70" r={r} fill="none" stroke={colors[i++ % colors.length]} strokeWidth={stroke} strokeDasharray={`${dash} ${c - dash}`} transform={`rotate(${(acc * 360 - 90).toFixed(2)} 70 70)`} />
        )
        acc += frac
    }
    return (
        <svg className="donut" width={140} height={140} viewBox="0 0 140 140" aria-label="Votes distribution">
            <circle cx="70" cy="70" r={r} fill="none" stroke="#1f2937" strokeWidth={stroke} />
            {arcs}
            <text x="50%" y="50%" dominantBaseline="middle" textAnchor="middle" fill="#e5e7eb" fontSize="18" fontWeight={700}>
                {avg != null ? (Number.isInteger(avg) ? avg.toFixed(0) : avg.toFixed(1)) : ''}
            </text>
        </svg>
    )
}

function Bubble({ kind, text, angle, axisA = 1, axisB = 1 }: { kind: 'speech' | 'thought'; text: string; angle: number; axisA?: number; axisB?: number }) {
    const x = Math.cos(angle) * axisA
    const y = Math.sin(angle) * axisB

    let tailClass = ''
    let style: React.CSSProperties = {}

    // Distance logic:
    // To overlap the avatar (r=24px), we need the tail to penetrate the avatar circle.
    // The "gap" is the distance from seat center to bubble edge.
    // Tail length is approx 20px. 
    // If we want 8px overlap: Gap should be roughly AvatarRadius (24) + Tail (20) - Overlap (8) = 36px.
    const gap = 85

    if (Math.abs(y) > Math.abs(x)) {
        if (y < 0) {
            style = { bottom: `${gap}px`, left: '50%', transform: 'translateX(-50%)' }
            tailClass = 'bottom'
        } else {
            style = { top: `${gap}px`, left: '50%', transform: 'translateX(-50%)' }
            tailClass = 'top'
        }
    } else {
        if (x < 0) {
            style = { right: `${gap}px`, top: '50%', transform: 'translateY(-50%)' }
            tailClass = 'right'
        } else {
            style = { left: `${gap}px`, top: '50%', transform: 'translateY(-50%)' }
            tailClass = 'left'
        }
    }

    return (
        <div className={`bubble ${kind}`} style={style}>
            <span className="bubble-text">{text}</span>
            <SeamlessTail kind={kind} side={tailClass as any} />
        </div>
    )
}

function SeamlessTail({ kind, side }: { kind: 'speech' | 'thought'; side: 'top' | 'bottom' | 'left' | 'right' }) {
    let svgStyle: React.CSSProperties = { position: 'absolute', overflow: 'visible', pointerEvents: 'none' };

    // Path for a "horn" shape (curved triangle)
    // Points from the bubble base down to the tip
    const hornPath = "M -10 0 Q 0 0, 0 28 Q 10 4, 10 0 Z";

    let shift: React.CSSProperties = {};

    // Logic to position and rotate the horn based on the side of the bubble it's attached to
    switch (side) {
        case 'bottom':
            shift = { bottom: '-29px', left: '50%', transform: 'translateX(-50%)' };
            break;
        case 'top':
            shift = { top: '-29px', left: '50%', transform: 'translateX(-50%) rotate(180deg)' };
            break;
        case 'left':
            shift = { left: '-22px', top: '50%', transform: 'translateY(-50%) rotate(90deg)' };
            break;
        case 'right':
            shift = { right: '-22px', top: '50%', transform: 'translateY(-50%) rotate(-90deg)' };
            break;
    }

    if (kind === 'thought') {
        return (
            <div style={{ ...svgStyle, ...shift }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, transform: 'translateY(10px)' }}>
                    <div style={{ width: 16, height: 16, borderRadius: '50%', background: 'white' }}></div>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'white', transform: 'translateX(-3px)' }}></div>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'white' }}></div>
                </div>
            </div>
        );
    }

    return (
        <div style={{ ...svgStyle, ...shift, width: 20, height: 30 }}>
            <svg width="20" height="30" viewBox="-10 0 20 30" style={{ overflow: 'visible' }}>
                <path d={hornPath} fill="white" />
            </svg>
        </div>
    );
}