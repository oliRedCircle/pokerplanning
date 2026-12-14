// Tiny dependency-free confetti fireworks drawn on a temporary full-screen canvas.

const COLORS = ['#60a5fa', '#f472b6', '#34d399', '#f59e0b', '#a78bfa', '#f87171', '#22d3ee', '#fde047']

type Particle = {
    x: number
    y: number
    vx: number
    vy: number
    size: number
    color: string
    rot: number
    vrot: number
    life: number
    ttl: number
    round: boolean
}

function burst(x: number, y: number, count: number): Particle[] {
    return Array.from({ length: count }, () => {
        const angle = Math.random() * Math.PI * 2
        const speed = 4 + Math.random() * 9
        return {
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 2,
            size: 5 + Math.random() * 6,
            color: COLORS[Math.floor(Math.random() * COLORS.length)],
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.4,
            life: 0,
            ttl: 90 + Math.random() * 60,
            round: Math.random() < 0.3
        }
    })
}

export function fireConfetti(): void {
    if (typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const canvas = document.createElement('canvas')
    const dpr = window.devicePixelRatio || 1
    const w = window.innerWidth
    const h = window.innerHeight
    canvas.width = w * dpr
    canvas.height = h * dpr
    Object.assign(canvas.style, {
        position: 'fixed',
        inset: '0',
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: '1000'
    })
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    document.body.appendChild(canvas)

    const particles: Particle[] = []
    // Several staggered bursts at random spots in the upper half of the screen
    const bursts = 5
    const timers: number[] = []
    for (let i = 0; i < bursts; i++) {
        timers.push(
            window.setTimeout(() => {
                particles.push(...burst(w * (0.2 + Math.random() * 0.6), h * (0.2 + Math.random() * 0.3), 70))
            }, i * 280)
        )
    }

    let raf = 0
    const endAt = performance.now() + bursts * 280 + 3500
    const frame = (now: number) => {
        ctx.clearRect(0, 0, w, h)
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i]
            p.life++
            p.vx *= 0.985
            p.vy = p.vy * 0.985 + 0.22 // drag + gravity
            p.x += p.vx
            p.y += p.vy
            p.rot += p.vrot
            if (p.life > p.ttl || p.y > h + 20) {
                particles.splice(i, 1)
                continue
            }
            ctx.save()
            ctx.globalAlpha = Math.max(0, Math.min(1, (p.ttl - p.life) / 30))
            ctx.translate(p.x, p.y)
            ctx.rotate(p.rot)
            ctx.fillStyle = p.color
            if (p.round) {
                ctx.beginPath()
                ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2)
                ctx.fill()
            } else {
                ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
            }
            ctx.restore()
        }
        if (now < endAt || particles.length) raf = requestAnimationFrame(frame)
        else canvas.remove()
    }
    raf = requestAnimationFrame(frame)

    // Safety net: never leave the canvas behind
    window.setTimeout(() => {
        timers.forEach(clearTimeout)
        cancelAnimationFrame(raf)
        canvas.remove()
    }, 12000)
}
