import { useEffect, useRef } from 'react'
import type { Point } from '../layout'

export type Flight = { id: string; emoji: string; from: Point; to: Point; targetId: string }

type Props = {
    flight: Flight
    onImpact: (flight: Flight) => void
    onDone: (flight: Flight) => void
}

const STEPS = 24

/**
 * An emoji thrown from `from` to `to`: parabolic flight while spinning, a squash on
 * impact, then it bounces back and falls away. Driven by the Web Animations API with
 * keyframes computed from the real launcher/target positions.
 */
export function Projectile({ flight, onImpact, onDone }: Props) {
    const ref = useRef<HTMLDivElement>(null)
    const cbRef = useRef({ onImpact, onDone })
    cbRef.current = { onImpact, onDone }

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const { from, to } = flight
        const dx = to.x - from.x
        const dy = to.y - from.y
        const dist = Math.hypot(dx, dy)

        const flightMs = Math.max(550, Math.min(1100, 400 + dist * 0.9))
        const afterMs = 900
        const total = flightMs + afterMs
        const flightEnd = flightMs / total
        const arc = Math.max(70, dist * 0.3)
        const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 360)
        const at = (x: number, y: number, rot: number, scale: number) =>
            `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})`

        const frames: Keyframe[] = []
        for (let i = 0; i <= STEPS; i++) {
            const t = i / STEPS
            frames.push({
                offset: t * flightEnd,
                transform: at(from.x + dx * t, from.y + dy * t - 4 * arc * t * (1 - t), spin * t, 0.6 + 0.5 * Math.sin(Math.PI * t) + 0.1 * t),
                opacity: Math.min(1, t / 0.1)
            })
        }
        // Impact squash
        frames.push({ offset: flightEnd + 0.04, transform: at(to.x, to.y, spin, 1.4) + ' scale(1, 0.6)', opacity: 1 })
        // Random bounce: any sideways direction, random height, sometimes a second small hop
        const side = Math.random() < 0.5 ? -1 : 1
        const reach = 30 + Math.random() * 110
        const height = 40 + Math.random() * 90
        const twist = (Math.random() - 0.5) * 540
        const hop2 = Math.random() < 0.5
        const b1x = to.x + side * reach * 0.5
        frames.push({ offset: flightEnd + 0.14, transform: at(b1x, to.y - height, spin + twist * 0.5, 1) })
        let lastX = b1x
        let t = flightEnd + 0.26
        if (hop2) {
            // land, then a smaller second hop
            lastX = to.x + side * reach
            frames.push({ offset: t, transform: at(lastX, to.y + 25, spin + twist * 0.8, 1) })
            frames.push({ offset: t + 0.1, transform: at(lastX + side * 25, to.y - height * 0.35, spin + twist, 0.95) })
            t += 0.2
            lastX += side * 25
        }
        frames.push({
            offset: 1,
            transform: at(lastX + side * (20 + Math.random() * 60), to.y + 320, spin + twist * 1.5, 0.8),
            opacity: 0
        })

        const anim = el.animate(frames, { duration: total, easing: 'linear', fill: 'forwards' })
        const impactTimer = window.setTimeout(() => cbRef.current.onImpact(flight), flightMs)
        anim.onfinish = () => cbRef.current.onDone(flight)
        return () => {
            window.clearTimeout(impactTimer)
            anim.cancel()
        }
    }, [flight])

    return (
        <div ref={ref} className="projectile emoji" style={{ opacity: 0 }}>
            <span className="emoji-glyph" aria-hidden>
                {flight.emoji}
            </span>
        </div>
    )
}
