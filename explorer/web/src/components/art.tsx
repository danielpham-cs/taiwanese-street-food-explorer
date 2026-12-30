// Line drawings in the logo's manner: ink outlines, and stippling (dots, denser in the shadow) for shading.
// Every dot is placed by a seeded generator, so a drawing is the same on every visit and on the server's render.
import { useEffect, useRef, useState, type SVGProps } from 'react'
import { cn } from '../lib/cn'

/** mulberry32: a small seeded random generator */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Dots inside a box, kept where `density` (0..1) says the shadow is: the stippler's shading. */
function stipple(seed: number, count: number, box: [number, number, number, number], density: (x: number, y: number) => number, r = 0.8) {
  const random = rng(seed)
  const [x0, y0, w, h] = box
  const dots: [number, number, number][] = []
  for (let i = 0; i < count; i++) {
    const x = x0 + random() * w
    const y = y0 + random() * h
    if (random() < density(x, y)) dots.push([x, y, r * (0.7 + random() * 0.6)])
  }
  return dots
}

const Dots = ({ dots, className }: { dots: [number, number, number][]; className?: string }) => (
  <g className={className}>
    {dots.map(([x, y, r], i) => <circle key={i} cx={x.toFixed(1)} cy={y.toFixed(1)} r={r.toFixed(2)} />)}
  </g>
)

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

type ArtProps = SVGProps<SVGSVGElement> & { className?: string }

/** One paper lantern, its top at (x, y): ribs, caps, a tassel, and the right side stippled. */
function Lantern({ x, y, scale = 1, seed, red }: { x: number; y: number; scale?: number; seed: number; red: boolean }) {
  const rx = 15 * scale
  const ry = 19 * scale
  const cy = y + 6 * scale + ry
  const inside = (px: number, py: number) => ((px - x) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1
  const dots = stipple(seed, 260, [x - rx, cy - ry, rx * 2, ry * 2], (px, py) => (inside(px, py) ? Math.max(0, (px - x) / rx + 0.25) * 0.9 : 0), 0.75 * scale)
  return (
    <g>
      <path {...line} d={`M${x} ${y - 10 * scale}V${y}`} />
      <rect {...line} x={x - 6 * scale} y={y} width={12 * scale} height={6 * scale} rx={1.5} />
      <ellipse {...line} cx={x} cy={cy} rx={rx} ry={ry} className={red ? 'fill-accent-soft' : 'fill-card'} />
      {[-0.55, 0, 0.55].map((k) => (
        <path key={k} {...line} strokeWidth={0.9} d={`M${x} ${cy - ry}Q${x + k * rx * 1.6} ${cy} ${x} ${cy + ry}`} />
      ))}
      <Dots dots={dots} className={red ? 'fill-accent' : 'fill-ink'} />
      <rect {...line} x={x - 6 * scale} y={cy + ry} width={12 * scale} height={5 * scale} rx={1.5} />
      {[-3, 0, 3].map((k) => (
        <path key={k} {...line} strokeWidth={1} className={red ? 'text-accent' : undefined} d={`M${x + k * scale} ${cy + ry + 5 * scale}v${10 * scale}`} />
      ))}
    </g>
  )
}

/** A string of lanterns across the whole width of the page, as over a night market. It is drawn at the width it
 *  is shown (1 unit = 1 px), so the lanterns keep one size, 0.71 on phones and 1 from 768 px up, as many as fit
 *  about 150 px apart (85 on phones); the string hangs from a nail at each end. It takes the height it needs. */
export function Lanterns({ className }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1200 : window.innerWidth))
  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const scale = width < 768 ? 0.71 : 1
  const sag = Math.min(Math.max(width * 0.035, 22), 56)
  const p0 = [14, 16]
  const p1 = [width / 2, 16 + sag * 2]
  const p2 = [width - 14, 16]
  const at = (t: number) => [
    (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0],
    (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1],
  ]
  const count = Math.max(3, Math.round((width - 28) / (width < 768 ? 85 : 150)))
  // the lowest point: the string's middle (16 + sag), a lantern hung 10 below it and 59 long, and a little room
  const height = Math.ceil(16 + sag + (10 + 59) * scale + 6)
  return (
    <div ref={box} className={cn('w-full', className)} style={{ height }} aria-hidden="true">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block text-ink">
        <path {...line} d={`M${p0} Q${p1} ${p2}`} />
        {[p0, p2].map(([x, y]) => (
          <g key={x}>
            <circle cx={x} cy={y} r={4.5} {...line} className="fill-card" />
            <circle cx={x} cy={y} r={1.4} className="fill-ink" />
          </g>
        ))}
        {Array.from({ length: count }, (_, i) => {
          const [x, y] = at((i + 0.5) / count)
          return <Lantern key={i} x={x} y={y + 10 * scale} seed={i + 3} red={i % 2 === 0} scale={scale * (i % 3 === 1 ? 0.85 : 1)} />
        })}
      </svg>
    </div>
  )
}

/** 籤筒: a bamboo tube of fortune sticks, the left side in shadow. `shake` rocks it (styles.css). */
export function FortuneTube({ className, label = '籤', ...props }: ArtProps & { label?: string }) {
  const dots = stipple(11, 900, [22, 46, 76, 104], (x) => Math.max(0, (60 - x) / 38) * 0.85)
  const sticks = [[-16, -10], [-8, 4], [0, -16], [8, 2], [16, -8], [-3, -2], [11, -20]]
  return (
    <svg viewBox="0 0 120 160" aria-hidden="true" className={cn('text-ink', className)} {...props}>
      {sticks.map(([dx, lean], i) => (
        <g key={i} transform={`rotate(${lean / 3} 60 50)`}>
          <rect {...line} x={56 + dx} y={6 + Math.abs(lean) / 2} width={7} height={52} rx={2} className="fill-card" />
          <path {...line} strokeWidth={0.8} d={`M${59.5 + dx} ${12 + Math.abs(lean) / 2}v14`} />
        </g>
      ))}
      <rect {...line} x={22} y={46} width={76} height={104} rx={6} className="fill-card" />
      <ellipse {...line} cx={60} cy={46} rx={38} ry={7} className="fill-fill" />
      {[64, 128].map((y) => <path key={y} {...line} strokeWidth={1} d={`M22 ${y}h76M22 ${y + 4}h76`} />)}
      <Dots dots={dots} className="fill-ink" />
      <rect {...line} x={45} y={78} width={30} height={40} rx={2} className="fill-card" />
      <text x={60} y={106} textAnchor="middle" className="fill-accent font-display" fontSize={22}>{label}</text>
    </svg>
  )
}

/** One fortune stick, held out: its number on it, the tip in seal red. */
export function FortuneStick({ n, className }: { n: string; className?: string }) {
  return (
    <svg viewBox="0 0 28 150" aria-hidden="true" className={cn('text-ink', className)}>
      <rect {...line} x={4} y={4} width={20} height={142} rx={4} className="fill-card" />
      <rect x={4.7} y={4.7} width={18.6} height={22} rx={3.4} className="fill-accent" />
      <text x={14} y={36} className="fill-ink font-display" fontSize={12} style={{ writingMode: 'vertical-rl' }}>{n}</text>
    </svg>
  )
}

/** A bowl with steam and chopsticks: for a day with nothing written down yet. */
export function Bowl({ className, ...props }: ArtProps) {
  const dots = stipple(5, 700, [14, 58, 112, 46], (x, y) => {
    const inBowl = y > 62 && Math.abs(x - 70) < 56 - (y - 62) * 0.55
    return inBowl ? Math.max(0, (x - 58) / 60) * 0.9 : 0
  })
  return (
    <svg viewBox="0 0 140 120" aria-hidden="true" className={cn('text-ink', className)} {...props}>
      {[48, 66, 84].map((x, i) => <path key={x} {...line} strokeWidth={1.1} d={`M${x} ${48 - i * 2}c-7 -8 7 -12 0 -20s7 -12 0 -18`} />)}
      <path {...line} d="M86 20 L132 52 M80 26 L128 58" />
      <path {...line} d="M10 62h120" />
      <path {...line} d="M14 62c4 26 26 42 56 42s52-16 56-42" className="fill-card" />
      <Dots dots={dots} className="fill-ink" />
      <path {...line} d="M52 104l-4 10h44l-4-10" />
      <path {...line} strokeWidth={1} d="M26 74c12 4 28 6 44 6s32-2 44-6" />
    </svg>
  )
}

/** A passport booklet with a seal on its cover. */
export function Booklet({ className, ...props }: ArtProps) {
  const dots = stipple(9, 600, [30, 10, 80, 100], (x) => Math.max(0, (x - 70) / 40) * 0.8)
  return (
    <svg viewBox="0 0 140 120" aria-hidden="true" className={cn('text-ink', className)} {...props}>
      <rect {...line} x={34} y={14} width={78} height={98} rx={5} transform="rotate(6 73 63)" className="fill-fill" />
      <rect {...line} x={28} y={10} width={78} height={98} rx={5} className="fill-card" />
      <Dots dots={dots} className="fill-ink" />
      <path {...line} strokeWidth={1} d="M38 10v98" />
      <circle {...line} cx={70} cy={50} r={20} className="text-accent" strokeWidth={1.6} />
      <circle {...line} cx={70} cy={50} r={16} className="text-accent" strokeWidth={0.9} strokeDasharray="1.5 2.5" />
      <text x={70} y={57} textAnchor="middle" className="fill-accent font-display" fontSize={18}>食</text>
      <path {...line} strokeWidth={1} d="M50 86h40M56 94h28" />
    </svg>
  )
}
