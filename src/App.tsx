import { useCallback, useMemo, useState, useRef, useEffect } from 'react'
import { Card } from './components/Card'
import { Projectile, Flight } from './components/Projectile'
import { createClient, Participant, Role, StateMessage, Avatar, ServerEvent } from './realtime'
import { A_VOTERS, B_VOTERS, A_OBSERVERS, B_OBSERVERS, cardPose, ellipsePoint, seatAngle, Point } from './layout'
import { analyzeVotes } from './stats'
import { fireConfetti } from './confetti'

const AVATARS = ['🙂', '😎', '🤖', '🐱', '🐶', '🦊', '🐼', '🐵', '🦄', '🐸', '🐯', '🐹', '🐰', '🐨', '🐷', '🐮', '🐔', '🐙', '🐝', '🦉', '🦋', '🐢']

function loadCodes(): Record<string, string> {
    try {
        return JSON.parse(localStorage.getItem('pp.codes') || '{}') as Record<string, string>
    } catch {
        return {}
    }
}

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
                if (prev && prev.room === s.room) {
                    const prevVoters = prev.participants.filter((p) => p.role === 'voter')
                    const prevPile = prevVoters.filter((p) => p.hasVoted)
                    const currVoters = s.participants.filter((p) => p.role === 'voter')
                    const currById = new Map(currVoters.map((p) => [p.id, p]))
                    const n = prevPile.length || 1
                    prevPile.forEach((p, idx) => {
                        const curr = currById.get(p.id)
                        if (!curr || !curr.hasVoted) {
                            // Card goes from its place on the table back to the owner's seat
                            const from = cardPose({
                                revealed: prev.revealed,
                                stackIndex: idx,
                                stackCount: n,
                                voterIndex: prevVoters.findIndex((q) => q.id === p.id),
                                voterCount: prevVoters.length
                            })
                            const vIndex = currVoters.findIndex((q) => q.id === p.id)
                            const to = vIndex >= 0 ? ellipsePoint(vIndex, currVoters.length, A_VOTERS, B_VOTERS) : { x: 0, y: 0 }
                            setReturningCards((rc) => ({
                                ...rc,
                                [p.id]: { fromX: from.x, fromY: from.y, fromRot: from.rot, fromScale: from.scale, flip: !!prev.revealed, toX: to.x, toY: to.y, value: p.value }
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
                    currVoters.forEach((p, vIndex) => {
                        const was = prevById.get(p.id)
                        if (p.hasVoted && (!was || !was.hasVoted)) {
                            const from = ellipsePoint(vIndex, currVoters.length, A_VOTERS, B_VOTERS)
                            setArrivingCards((ac) => ({ ...ac, [p.id]: { fromX: from.x, fromY: from.y, fromRot: 0, fromFlipDeg: 0 } }))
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
            },
            (err) => setJoinError(err.message),
            () => {
                // Connection closed by the server or the network
                setJoinError((cur) => cur ?? (roomRef.current ? 'Connection lost.' : 'Could not connect to the server.'))
                roomRef.current = null
                setRoomState(null)
            }
        )
    )

    const [roomState, setRoomState] = useState<StateMessage | null>(null)
    const [joinError, setJoinError] = useState<string | null>(null)
    const [returningCards, setReturningCards] = useState<Record<string, { fromX: number; fromY: number; fromRot: number; fromScale: number; flip: boolean; toX: number; toY: number; value?: string | null }>>({})
    const [arrivingCards, setArrivingCards] = useState<Record<string, { fromX: number; fromY: number; fromRot: number; fromFlipDeg: number }>>({})
    const [joinParams, setJoinParams] = useState(() => {
        const name = localStorage.getItem('pp.name') || 'Guest'
        const avatar = (localStorage.getItem('pp.avatar') as Avatar) || '🙂'
        const room = localStorage.getItem('pp.room') || 'demo'
        return { room, name, role: 'voter' as Role, avatar, code: loadCodes()[room] || '' }
    })
    const codeInputRef = useRef<HTMLInputElement>(null)
    const [codeCopied, setCodeCopied] = useState(false)
    const [selectedValue, setSelectedValue] = useState<string | null>(null)
    const icon = useMemo(() => (Math.floor(Math.random() * 7) + 1), [])

    const joined = !!roomState
    const participants: Participant[] = roomState?.participants ?? []
    const voters = participants.filter((p) => p.role === 'voter')
    const observers = participants.filter((p) => p.role === 'observer')
    const self = participants.find((p) => p.id === roomState?.selfId)
    const isMaster = !!self?.isMaster
    const values = useMemo(() => roomState?.deck.values ?? [], [roomState?.deck])
    // The highlighted card follows the server state, so it clears with "Clear votes" or a deck change
    const selectedIndex = self?.hasVoted && selectedValue !== null ? values.indexOf(selectedValue) : -1

    const onSelect = useCallback(
        (idx: number) => {
            setSelectedValue(values[idx])
            client.vote(values[idx])
        },
        [client, values]
    )
    const onClear = useCallback(() => {
        setSelectedValue(null)
        client.withdraw()
    }, [client])

    const votedCount = voters.filter((v) => v.hasVoted).length
    const votePct = voters.length ? Math.round((votedCount / voters.length) * 100) : 0

    // Highest/lowest estimates and consensus, once votes are revealed
    const analysis = useMemo(
        () => (roomState?.revealed ? analyzeVotes(voters, values) : null),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [roomState]
    )
    const consensus = !!analysis?.consensus
    useEffect(() => {
        if (consensus) fireConfetti()
    }, [consensus])

    const [hoveredId, setHoveredId] = useState<string | null>(null)
    const [flights, setFlights] = useState<Flight[]>([])
    const [hitIds, setHitIds] = useState<Record<string, number>>({})
    const hitCounter = useRef(0)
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // Position of a participant (voter seat or observer ring) relative to the table center
    const coordFor = useCallback((id: string): Point | null => {
        const parts = roomRef.current?.participants || []
        const vs = parts.filter((p: Participant) => p.role === 'voter')
        const os = parts.filter((p: Participant) => p.role === 'observer')
        const vIndex = vs.findIndex((p: Participant) => p.id === id)
        if (vIndex >= 0) return ellipsePoint(vIndex, vs.length, A_VOTERS, B_VOTERS)
        const oIndex = os.findIndex((p: Participant) => p.id === id)
        if (oIndex >= 0) return ellipsePoint(oIndex, os.length, A_OBSERVERS, B_OBSERVERS)
        return null
    }, [])

    // A projectile flies from the thrower to the target (voter or observer)
    const launch = useCallback((senderId: string, targetId: string, emoji: string) => {
        const to = coordFor(targetId)
        if (!to) return
        const from =
            coordFor(senderId) ?? { x: Math.random() < 0.5 ? -620 : 620, y: Math.floor(Math.random() * 240 - 120) }
        const flight: Flight = { id: Math.random().toString(36).slice(2), emoji, from, to, targetId }
        setFlights((arr) => [...arr, flight])
    }, [coordFor])

    const onImpact = useCallback((f: Flight) => {
        const token = ++hitCounter.current
        setHitIds((h) => ({ ...h, [f.targetId]: token }))
        setTimeout(() => {
            setHitIds((h) => {
                if (h[f.targetId] !== token) return h
                const next = { ...h }
                delete next[f.targetId]
                return next
            })
        }, 500)
    }, [])
    const onFlightDone = useCallback((f: Flight) => {
        setFlights((arr) => arr.filter((q) => q.id !== f.id))
    }, [])

    // Route server events (projectiles and speech/thought bubbles) with the latest callbacks
    useEffect(() => {
        onEventRef.current = (e: ServerEvent) => {
            if (e.type === 'click-user') {
                launch(e.senderId, e.targetId, e.emoji)
            } else if (e.type === 'bubble') {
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
        }
    }, [launch])

    // Persist name, avatar, room as user changes them on join screen
    useEffect(() => { localStorage.setItem('pp.name', joinParams.name) }, [joinParams.name])
    useEffect(() => { localStorage.setItem('pp.avatar', joinParams.avatar) }, [joinParams.avatar])
    useEffect(() => { localStorage.setItem('pp.room', joinParams.room) }, [joinParams.room])

    // Remember the room code of rooms we successfully joined (master gets it from the server)
    useEffect(() => {
        const room = roomState?.room
        const code = roomState?.code ?? joinParams.code
        if (!room || !code) return
        try {
            localStorage.setItem('pp.codes', JSON.stringify({ ...loadCodes(), [room]: code }))
        } catch { }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [roomState?.room, roomState?.code])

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

    // Put the cursor in the code field when the server asks for it
    useEffect(() => {
        if (joinError && !joined) codeInputRef.current?.focus()
    }, [joinError, joined])

    const join = useCallback(
        (e: React.FormEvent) => {
            e.preventDefault()
            setJoinError(null)
            client.join(joinParams)
        },
        [client, joinParams]
    )

    const leave = useCallback(() => {
        client.disconnect()
        roomRef.current = null
        setRoomState(null)
        setSelectedValue(null)
        setFlights([])
        setBubbles({})
        setReturningCards({})
        setArrivingCards({})
        setJoinError(null)
    }, [client])

    const copyCode = useCallback(() => {
        const code = roomState?.code
        if (!code) return
        navigator.clipboard?.writeText(code).then(() => {
            setCodeCopied(true)
            setTimeout(() => setCodeCopied(false), 1500)
        }).catch(() => { })
    }, [roomState?.code])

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
                        {AVATARS.map((av) => (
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
                    {/* Active rooms quick-join (the code is required unless we already know it) */}
                    {!!activeRooms.length && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {activeRooms.map((r) => (
                                <button
                                    key={r.id}
                                    type="button"
                                    className="clear"
                                    onClick={() => {
                                        const params = { ...joinParams, room: r.id, code: loadCodes()[r.id] || '' }
                                        setJoinParams(params)
                                        setJoinError(null)
                                        if (params.code) client.join(params)
                                        else codeInputRef.current?.focus()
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
                    <input
                        ref={codeInputRef}
                        aria-label="Room code"
                        className="code-input"
                        value={joinParams.code}
                        onChange={(e) => setJoinParams({ ...joinParams, code: e.target.value.toUpperCase() })}
                        placeholder="Room code (empty to create)"
                        maxLength={12}
                        autoComplete="off"
                        spellCheck={false}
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
                {joinError && <div className="join-error" role="alert">{joinError}</div>}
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
                    const angle = seatAngle(i, voters.length)
                    const { x, y } = ellipsePoint(i, voters.length, A_VOTERS, B_VOTERS)
                    return (
                        <div
                            key={p.id}
                            className={`seat${p.hasVoted ? ' voted' : ''}${hoveredId === p.id ? ' highlight' : ''}`}
                            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
                            onMouseEnter={() => setHoveredId(p.id)}
                            onMouseLeave={() => setHoveredId((h) => (h === p.id ? null : h))}
                        >
                            <div
                                className={`avatar-bubble${hitIds[p.id] ? ` hit hit-${hitIds[p.id] % 2}` : ''}`}
                                title={p.name}
                                aria-label={`${p.name} ${p.role}`}
                                onClick={() => client.throwAt(p.id, emojiFromTheme(projTheme))}
                            >
                                <span>{p.avatar}</span>
                                {p.isMaster && <span className="master-crown" title="Room master">👑</span>}
                                {analysis?.maxIds.has(p.id) && <span className="score-badge high" title="Highest estimate">▲</span>}
                                {analysis?.minIds.has(p.id) && <span className="score-badge low" title="Lowest estimate">▼</span>}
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
                    const angle = seatAngle(i, observers.length)
                    const { x, y } = ellipsePoint(i, observers.length, A_OBSERVERS, B_OBSERVERS)
                    return (
                        <div
                            key={p.id}
                            className={`observer${hoveredId === p.id ? ' highlight' : ''}`}
                            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
                            onMouseEnter={() => setHoveredId(p.id)}
                            onMouseLeave={() => setHoveredId((h) => (h === p.id ? null : h))}
                        >
                            <div
                                className={`avatar-bubble small${hitIds[p.id] ? ` hit hit-${hitIds[p.id] % 2}` : ''}`}
                                title={p.name}
                                aria-label={`${p.name} ${p.role}`}
                                onClick={() => client.throwAt(p.id, emojiFromTheme(projTheme))}
                            >
                                <span>{p.avatar}</span>
                                {p.isMaster && <span className="master-crown" title="Room master">👑</span>}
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
                            const revealed = !!roomState?.revealed
                            // Hidden: messy stack in the center. Revealed: on an ellipse, in front of the owner.
                            const pose = cardPose({
                                revealed,
                                stackIndex: idx,
                                stackCount: arr.length,
                                voterIndex: voters.findIndex((q) => q.id === v.id),
                                voterCount: voters.length
                            })
                            const flip = revealed ? ' rotateY(180deg)' : ''
                            return (
                                <div
                                    key={v.id}
                                    className={`pile-card${arrivingCards[v.id] ? ' arriving' : ''}${hoveredId === v.id ? ' highlight' : ''}`}
                                    style={{
                                        transform: `translate(-50%, -50%) translate(${pose.x}px, ${pose.y}px) rotate(${pose.rot}deg)${flip} scale(${pose.scale})`,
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
                                transform: `translate(-50%, -50%) translate(${info.fromX}px, ${info.fromY}px) rotate(${info.fromRot}deg)${info.flip ? ' rotateY(180deg)' : ''} scale(${info.fromScale})`,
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
                    {flights.map((f) => (
                        <Projectile key={f.id} flight={f} onImpact={onImpact} onDone={onFlightDone} />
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

            {/* Bubble input: text area with its buttons at the end */}
            <div className="bubble-input">
                <div className="bubble-field">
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
                        placeholder="Say something (Enter: speak, Shift+Enter: think)"
                        aria-label="Message"
                    />
                    <span className="char-count">{150 - bubbleText.length}</span>
                </div>
                <div className="bubble-actions">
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
                <div className="footer-row">
                    <span className="room-info">
                        Room <strong>{roomState?.room}</strong>
                        {isMaster && roomState?.code && (
                            <button
                                type="button"
                                className="code-chip"
                                onClick={copyCode}
                                title="Share this code so teammates can join (click to copy)"
                            >
                                Code: <strong>{roomState.code}</strong> {codeCopied ? '✓ copied' : '⧉'}
                            </button>
                        )}
                        <button type="button" className="clear small" onClick={leave}>Leave</button>
                    </span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        Deck
                        {isMaster ? (
                            <select
                                className="footer-select"
                                value={roomState?.deck.id}
                                onChange={(e) => client.setDeck(e.target.value)}
                                title="Changing the deck clears the current votes"
                            >
                                {roomState?.decks.map((d) => (
                                    <option key={d.id} value={d.id}>{d.name}</option>
                                ))}
                            </select>
                        ) : (
                            <strong title="Only the room master can change the deck">{roomState?.deck.name}</strong>
                        )}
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
                                {AVATARS.map((av) => (
                                    <option key={av} value={av}>{av}</option>
                                ))}
                            </select>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <input type="checkbox" checked={self?.role === 'observer'} onChange={(e) => setRole(e.target.checked ? 'observer' : 'voter')} />
                            Observer
                        </label>
                    </span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <input type="checkbox" checked={!!roomState?.autoReveal} onChange={(e) => toggleAutoReveal(e.target.checked)} />
                        Auto reveal
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        Projectiles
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