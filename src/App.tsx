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
    const [joinParams, setJoinParams] = useState({
        room: 'demo',
        name: 'Guest',
        role: 'voter' as Role,
        avatar: '🙂' as Avatar
    })
    const values = useMemo(() => DEFAULT_VALUES, [])
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null)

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

    const votedCount = voters.filter((v) => v.hasVoted).length
    const votePct = voters.length ? Math.round((votedCount / voters.length) * 100) : 0

    const [hoveredId, setHoveredId] = useState<string | null>(null)
    type Proj = { id: string; emoji: string; x0: number; y0: number; xm: number; ym: number; x1: number; y1: number; theta1: number; theta2: number; fallRot: number }
    const [projectiles, setProjectiles] = useState<Proj[]>([])
    type Theme = 'sparkles' | 'love' | 'fun' | 'office' | 'nature' | 'party' | 'food' | 'sports'
    const [projTheme, setProjTheme] = useState<Theme>('sparkles')
    const [useViewerTheme, setUseViewerTheme] = useState<boolean>(false)
    const emojiFromTheme = useCallback((t: Theme) => {
        const sets: Record<Theme, string[]> = {
            sparkles: ['✨', '💫', '⭐', '🌟', '⚡', '🌠'],
            love: ['❤️', '💖', '💘', '💗', '💝', '💕'],
            fun: ['🎯', '🪄', '🎈', '🛸', '🍕', '🧸', '🎉'],
            office: ['📌', '📎', '📄', '✏️', '📊', '📐'],
            nature: ['🌿', '🌸', '🍃', '🌼', '🍀', '🌞'],
            party: ['🎉', '🎊', '🎆', '🎇', '🪅', '🪩'],
            food: ['🍕', '🍔', '🍟', '🍩', '🍪', '🍎'],
            sports: ['⚽', '🏀', '🏈', '🎾', '🏓', '🥏']
        }
        const arr = sets[t]
        return arr[Math.floor(Math.random() * arr.length)]
    }, [])
    const deg = (r: number) => (r * 180) / Math.PI
    const launchAt = useCallback((x1: number, y1: number, forcedEmoji?: string) => {
        const fromLeft = Math.random() < 0.5
        const x0 = fromLeft ? -420 : 420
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
        const rV = 220
        const rO = 320
        const room = roomRef.current
        const parts = room?.participants || []
        const vs = parts.filter((p: Participant) => p.role === 'voter')
        const os = parts.filter((p: Participant) => p.role === 'observer')
        const vIndex = vs.findIndex((p: Participant) => p.id === id)
        if (vIndex >= 0 && vs.length) {
            const angle = (vIndex / vs.length) * Math.PI * 2
            return { x: Math.cos(angle) * rV, y: Math.sin(angle) * rV }
        }
        const oIndex = os.findIndex((p: Participant) => p.id === id)
        if (oIndex >= 0 && os.length) {
            const angle = (oIndex / os.length) * Math.PI * 2
            return { x: Math.cos(angle) * rO, y: Math.sin(angle) * rO }
        }
        return null
    }, [])

    // Keep onEvent handler in sync with latest theme/rendering preference
    useEffect(() => {
        onEventRef.current = (e: ServerEvent) => {
            if (e.type !== 'click-user') return
            const pos = coordFor(e.targetId)
            if (!pos) return
            // If viewer preference is on, ignore sender emoji and use local theme
            launchAt(pos.x, pos.y, useViewerTheme ? undefined : e.emoji)
        }
    }, [coordFor, launchAt, useViewerTheme])

    const join = useCallback(
        (e: React.FormEvent) => {
            e.preventDefault()
            client.join(joinParams)
        },
        [client, joinParams]
    )

    const reveal = useCallback(() => client.reveal(), [client])
    const clearAll = useCallback(() => client.clearAll(), [client])
    const setRole = useCallback((role: Role) => client.setRole(role), [client])
    const toggleAutoReveal = useCallback((v: boolean) => client.setAutoReveal(v), [client])

    if (!joined) {
        return (
            <div className="container">
                <header className="header">
                    <h1>Planning Poker</h1>
                </header>
                <form className="join" onSubmit={join}>
                    <input
                        aria-label="Room name"
                        value={joinParams.room}
                        onChange={(e) => setJoinParams({ ...joinParams, room: e.target.value })}
                        placeholder="Room"
                    />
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
                <h1>Planning Poker</h1>
                <div style={{ display: 'flex', gap: 8 }}>
                    <button className="clear" onClick={onClear} aria-label="Clear selection">
                        Clear
                    </button>
                    <button className="clear" onClick={reveal} aria-label="Reveal votes">
                        Reveal
                    </button>
                    <button className="clear" onClick={clearAll} aria-label="Clear all votes">
                        Clear votes
                    </button>
                </div>
            </header>

            <section className="table-wrap">
                <div className="table" role="img" aria-label="Poker table" />
                {/* Seats (voters) around the table */}
                {voters.map((p, i) => {
                    const angle = (i / voters.length) * Math.PI * 2
                    const r = 230
                    const x = Math.cos(angle) * r
                    const y = Math.sin(angle) * r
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
                            <div className="seat-name">{p.name}</div>
                        </div>
                    )
                })}

                {/* Observers outer ring */}
                {observers.map((p, i) => {
                    const angle = (i / observers.length) * Math.PI * 2
                    const r = 320
                    const x = Math.cos(angle) * r
                    const y = Math.sin(angle) * r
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
                                    className={`pile-card${hoveredId === v.id ? ' highlight' : ''}`}
                                    style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rot}deg)${flip}` }}
                                    onMouseEnter={() => setHoveredId(v.id)}
                                    onMouseLeave={() => setHoveredId((h) => (h === v.id ? null : h))}
                                >
                                    <div className="card-face card-back">PP</div>
                                    <div className="card-face card-front">{v.value}</div>
                                </div>
                            )
                        })}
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

            <aside className="footer" aria-live="polite">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <strong>Room:</strong> {roomState?.room}
                    <span>•</span>
                    <strong>Revealed:</strong> {roomState?.revealed ? 'Yes' : 'No'}
                    <span>•</span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <input type="checkbox" onChange={(e) => setRole(e.target.checked ? 'observer' : 'voter')} />
                        Observer
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <input type="checkbox" checked={!!roomState?.autoReveal} onChange={(e) => toggleAutoReveal(e.target.checked)} />
                        Auto reveal
                    </label>
                    <span>•</span>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        Projectile theme
                        <select value={projTheme} onChange={(e) => setProjTheme(e.target.value as Theme)}>
                            <option value="sparkles">Sparkles</option>
                            <option value="love">Love</option>
                            <option value="fun">Fun</option>
                            <option value="office">Office</option>
                            <option value="nature">Nature</option>
                            <option value="party">Party</option>
                            <option value="food">Food</option>
                            <option value="sports">Sports</option>
                        </select>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <input type="checkbox" checked={useViewerTheme} onChange={(e) => setUseViewerTheme(e.target.checked)} />
                        Render with my theme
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
