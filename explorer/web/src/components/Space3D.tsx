// The embedding map in 3-D: the same 606 vectors as the flat map, laid out by t-SNE in three dimensions
// (dataset/scripts/space.py), each recipe photo drawn as the photo itself, cut from one image the server makes
// (/api/space/atlas.jpg). A plain canvas, no 3-D library: the points are turned and put in perspective here, drawn
// far to near, and the far ones fade. Drag to turn it; pinch, Ctrl + scroll, the keys or the buttons zoom.
// It turns slowly by itself, except while the pointer is on it, for a few seconds after a touch, after the pause
// button, and from the start for visitors who ask for reduced motion.
import { House, Minus, Pause, Play, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { Space } from '../api'
import { useT } from '../i18n'
import { cn } from '../lib/cn'
import { PointTip } from './PointTip'

export type Show = 'both' | 'photos' | 'texts'
type Kind = 'photo' | 'text'
type Point3 = [number, number, number]
/** a pointed-at point; x and y are shares of the canvas's width and height */
type Hover = { i: number; kind: Kind; x: number; y: number }
type Camera = { yaw: number; pitch: number; zoom: number }
type Item = { i: number; kind: Kind; x: number; y: number; depth: number; size: number; alpha: number }
type Colors = { card: string; ink: string; ink2: string; ink3: string; line: string; photo: string; text: string; font: string }

/** what the drawing reads from the page, kept current by an effect */
type Scene = {
  show: Show
  /** the recipes of the dish pointed at or marked */
  members: Set<number>
  hover: Hover | null
  spin: boolean
  /** the marked dish's name, written above it */
  marked: string | null
  labels: Record<Kind, string>
}

/** what the page can ask of the drawing */
type View = {
  redraw: () => void
  place: (photo: Point3[], text: Point3[]) => void
  pick: (x: number, y: number) => Hover | null
  turn: (yaw: number, pitch: number) => void
  fling: (yaw: number, pitch: number) => void
  zoom: (factor: number) => void
  reset: () => void
  inside: (yes: boolean) => void
}

const DISTANCE = 3.4 // the camera's distance from the centre; every point is within 1 of it
const MIDDLE = 0.47 // the centre of the space is drawn this far down the canvas
const PHOTO = 0.058 // a photo's width in layout units, its rings included
const TEXT = 0.027 // a text square's width
const MIN_PHOTO = 11 // px at the centre: on a small screen photos are drawn at least this wide
const MIN_TEXT = 5
const MEMBER = 1.4 // the dish pointed at or marked is drawn this much larger
const HIT = 9 // px: the pointer only has to be this close to a point's centre
const START: Camera = { yaw: 0.45, pitch: 0.38, zoom: 1 }
const SPIN = 0.12 // radians a second
const TURN = 0.008 // radians per pixel dragged
const IDLE = 4000 // ms after a drag, a zoom or a key before it turns by itself again
const ZOOM: [number, number] = [0.6, 4]
const PITCH = 1.35 // radians: how far above or below the camera may go
const RING = 0.07 // the photo-colour ring around a photo, as a share of its tile
const GAP = 0.06 // the surface ring outside that, which keeps overlapping photos apart

const calm = () => document.documentElement.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const easeOut = (t: number) => 1 - (1 - t) ** 3
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

function readColors(element: Element): Colors {
  const style = getComputedStyle(document.documentElement)
  const get = (name: string) => style.getPropertyValue(name).trim()
  return {
    card: get('--color-card'), ink: get('--color-ink'), ink2: get('--color-ink-2'), ink3: get('--color-ink-3'),
    line: get('--color-line'), photo: get('--color-series-1'), text: get('--color-series-2'),
    font: getComputedStyle(element).fontFamily,
  }
}

function canvas2d(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return [canvas, canvas.getContext('2d')!] as const
}

/** a colour token (any CSS colour) at some opacity, for gradients */
function withAlpha(ctx: CanvasRenderingContext2D, color: string, alpha: number) {
  ctx.fillStyle = color
  const hex = String(ctx.fillStyle) // the canvas gives an opaque colour back as #rrggbb
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return color
  const value = parseInt(hex.slice(1), 16)
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

/** every photo with its two rings, made once per colour theme, so a frame only copies them */
function photoSheet(atlas: HTMLImageElement, space: Space, colors: Colors) {
  const { tile, columns } = space.atlas
  const ring = Math.round(tile * RING)
  const gap = Math.round(tile * GAP)
  const cell = tile + 2 * (ring + gap)
  const count = space.recipes.length
  const [canvas, ctx] = canvas2d(columns * cell, Math.ceil(count / columns) * cell)
  for (let i = 0; i < count; i++) {
    const x = (i % columns) * cell
    const y = Math.floor(i / columns) * cell
    ctx.fillStyle = colors.card
    ctx.beginPath()
    ctx.roundRect(x, y, cell, cell, cell * 0.26)
    ctx.fill()
    ctx.fillStyle = colors.photo
    ctx.beginPath()
    ctx.roundRect(x + gap, y + gap, cell - 2 * gap, cell - 2 * gap, (cell - 2 * gap) * 0.25)
    ctx.fill()
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x + gap + ring, y + gap + ring, tile, tile, tile * 0.22)
    ctx.clip()
    ctx.drawImage(atlas, (i % columns) * tile, Math.floor(i / columns) * tile, tile, tile, x + gap + ring, y + gap + ring, tile, tile)
    ctx.restore()
  }
  return { canvas, cell, columns }
}

/** a text's square, or a photo's dot until the photos arrive: one colour inside a surface ring */
function markSprite(color: string, colors: Colors, round: boolean) {
  const size = 48
  const gap = 7
  const [canvas, ctx] = canvas2d(size, size)
  const shape = (inset: number, radius: number) => {
    ctx.beginPath()
    if (round) ctx.arc(size / 2, size / 2, size / 2 - inset, 0, Math.PI * 2)
    else ctx.roundRect(inset, inset, size - 2 * inset, size - 2 * inset, radius)
  }
  ctx.fillStyle = colors.card
  shape(0, 11)
  ctx.fill()
  ctx.fillStyle = color
  shape(gap, 6)
  ctx.fill()
  return canvas
}

/** Sets the drawing up on a canvas. It reads the page's choices from scene, and stops when stop() is called. */
function createView(element: HTMLCanvasElement, space: Space, scene: { current: Scene | null }) {
  const ctx = element.getContext('2d')!
  const n = space.recipes.length
  // photos first, then texts: x, y, z for each
  const pos = new Float32Array(n * 6)
  const from = new Float32Array(n * 6)
  const to = new Float32Array(n * 6)
  let morph = { start: 0, length: 0, ease: easeOut }
  let placed = false
  const cam: Camera = { ...START }
  let tween: { start: number; from: Camera; to: Camera } | null = null
  const velocity = { yaw: 0, pitch: 0 }
  let touchedAt = -Infinity
  let pointerInside = false
  let width = 0
  let height = 0
  let ratio = 1
  let colors = readColors(element)
  let atlas: HTMLImageElement | null = null
  let sheet: ReturnType<typeof photoSheet> | null = null
  let textMark = markSprite(colors.text, colors, false)
  let photoMark = markSprite(colors.photo, colors, true)
  let drawn: Item[] = [] // in the order they were drawn, last on top
  let frame = 0
  let last = 0
  let dirty = true
  let visible = true

  const sprites = () => {
    textMark = markSprite(colors.text, colors, false)
    photoMark = markSprite(colors.photo, colors, true)
    sheet = atlas ? photoSheet(atlas, space, colors) : null
  }

  const image = new Image()
  image.onload = () => {
    atlas = image
    sprites()
    redraw()
  }
  image.src = space.atlas.url

  function camera() {
    const cy = Math.cos(cam.yaw)
    const sy = Math.sin(cam.yaw)
    const cp = Math.cos(cam.pitch)
    const sp = Math.sin(cam.pitch)
    const unit = Math.min(width * 0.41, height * 0.68) * cam.zoom // px per layout unit at the centre
    const project = (x: number, y: number, z: number) => {
      const x1 = x * cy + z * sy
      const z1 = z * cy - x * sy
      const y2 = y * cp - z1 * sp
      const depth = DISTANCE - (y * sp + z1 * cp)
      const k = (unit * DISTANCE) / depth
      return { x: width / 2 + x1 * k, y: height * MIDDLE - y2 * k, depth, k }
    }
    return { unit, project }
  }

  function paint() {
    const s = scene.current
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    drawn = []
    if (!s || !placed || !width) return
    const { unit, project } = camera()
    const active = s.members.size > 0
    const photoWidth = Math.max(PHOTO, MIN_PHOTO / unit)
    const textWidth = Math.max(TEXT, MIN_TEXT / unit)

    // where each kind of point is, for the floor and its glow
    const groups = (['photo', 'text'] as const).map((kind) => {
      const offset = kind === 'photo' ? 0 : n
      let x = 0
      let z = 0
      let bottom = Infinity
      for (let i = offset; i < offset + n; i++) {
        x += pos[i * 3]
        z += pos[i * 3 + 2]
        bottom = Math.min(bottom, pos[i * 3 + 1])
      }
      return { kind, x: x / n, z: z / n, bottom, shown: s.show === 'both' || s.show === `${kind}s` }
    })

    // a round floor under the points, whose rings show which way the space is turned, and each kind's colour
    // pooled on it beneath its points
    const floor = Math.min(groups[0].bottom, groups[1].bottom) - 0.12
    const strength = document.documentElement.dataset.theme === 'dark' ? 0.3 : 0.2
    ctx.globalAlpha = 1
    for (const group of groups) {
      if (!group.shown) continue
      const q = project(group.x, floor, group.z)
      const radius = 0.55 * q.k
      const color = group.kind === 'photo' ? colors.photo : colors.text
      ctx.save()
      ctx.translate(q.x, q.y)
      ctx.scale(1, Math.max(Math.abs(Math.sin(cam.pitch)), 0.06))
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
      glow.addColorStop(0, withAlpha(ctx, color, strength))
      glow.addColorStop(1, withAlpha(ctx, color, 0))
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.strokeStyle = colors.line
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const radius of [0.4, 0.8, 1.2]) {
      for (let a = 0; a <= 96; a++) {
        const angle = (a / 96) * Math.PI * 2
        const q = project(Math.cos(angle) * radius, floor, Math.sin(angle) * radius)
        if (a === 0) ctx.moveTo(q.x, q.y)
        else ctx.lineTo(q.x, q.y)
      }
    }
    for (let a = 0; a < 4; a++) {
      const angle = (a / 4) * Math.PI
      const p = project(Math.cos(angle) * 1.2, floor, Math.sin(angle) * 1.2)
      const q = project(-Math.cos(angle) * 1.2, floor, -Math.sin(angle) * 1.2)
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(q.x, q.y)
    }
    ctx.stroke()
    // the floor fades out before the canvas's edges, so it is never seen cut off; nothing else is drawn yet
    ctx.save()
    ctx.globalCompositeOperation = 'destination-in'
    ctx.translate(width / 2, height / 2)
    ctx.scale(width / 2, height / 2)
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    fade.addColorStop(0, '#000')
    fade.addColorStop(0.5, '#000')
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = fade
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()

    // every shown point, far to near; the far ones fade
    const items: Item[] = []
    for (const group of groups) {
      if (!group.shown) continue
      const offset = group.kind === 'photo' ? 0 : n
      const base = group.kind === 'photo' ? photoWidth : textWidth
      for (let i = 0; i < n; i++) {
        const j = (offset + i) * 3
        const q = project(pos[j], pos[j + 1], pos[j + 2])
        const member = s.members.has(i)
        const fog = 1 - 0.55 * clamp((q.depth - DISTANCE + 0.8) / 1.6, 0, 1)
        const alpha = !active ? fog : member ? Math.max(fog, 0.85) : fog * 0.16
        items.push({ i, kind: group.kind, x: q.x, y: q.y, depth: q.depth, size: base * q.k * (member ? MEMBER : 1), alpha })
      }
    }
    items.sort((a, b) => b.depth - a.depth)

    const draw = (item: Item) => {
      ctx.globalAlpha = item.alpha
      const half = item.size / 2
      if (item.kind === 'text') ctx.drawImage(textMark, item.x - half, item.y - half, item.size, item.size)
      else if (sheet) {
        const { canvas, cell, columns } = sheet
        const sx = (item.i % columns) * cell
        const sy = Math.floor(item.i / columns) * cell
        ctx.drawImage(canvas, sx, sy, cell, cell, item.x - half, item.y - half, item.size, item.size)
      } else ctx.drawImage(photoMark, item.x - half * 0.6, item.y - half * 0.6, item.size * 0.6, item.size * 0.6)
      drawn.push(item)
    }
    ctx.imageSmoothingQuality = 'high'
    for (const item of items) if (!active || !s.members.has(item.i)) draw(item)
    if (active) {
      // the dish on top: each photo joined to its own text, across the gap
      if (s.show === 'both') {
        ctx.globalAlpha = 0.9
        ctx.strokeStyle = colors.ink3
        ctx.lineWidth = 1.5
        ctx.beginPath()
        for (const i of s.members) {
          const a = project(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
          const b = project(pos[(n + i) * 3], pos[(n + i) * 3 + 1], pos[(n + i) * 3 + 2])
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
        }
        ctx.stroke()
      }
      for (const item of items) if (s.members.has(item.i)) draw(item)
    }

    ctx.globalAlpha = 1
    if (s.hover) {
      const { i, kind } = s.hover
      const item = drawn.find((it) => it.i === i && it.kind === kind)
      if (item) {
        const half = item.size / 2 + 3
        ctx.strokeStyle = colors.ink
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.roundRect(item.x - half, item.y - half, half * 2, half * 2, kind === 'photo' ? half * 0.5 : 4)
        ctx.stroke()
      }
    }

    // labels in the text colours, on a halo of the surface so they read over the points
    const label = (text: string, x: number, y: number, color: string) => {
      ctx.lineJoin = 'round'
      ctx.lineWidth = 5
      ctx.strokeStyle = colors.card
      ctx.strokeText(text, x, y)
      ctx.fillStyle = color
      ctx.fillText(text, x, y)
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.font = `600 13px ${colors.font}`
    // a name above some points as drawn: centred on them, clear of the highest one
    const above = (text: string, points: Item[], color: string) => {
      if (!points.length) return
      let x = 0
      let top = Infinity
      for (const item of points) {
        x += item.x
        top = Math.min(top, item.y - item.size / 2)
      }
      label(text, x / points.length, top - 6, color)
    }
    for (const group of groups) {
      if (group.shown) above(s.labels[group.kind], items.filter((item) => item.kind === group.kind), colors.ink2)
    }
    if (s.marked && !s.hover && active) {
      const kind = s.show === 'texts' ? 'text' : 'photo'
      ctx.font = `700 15px ${colors.font}`
      above(s.marked, items.filter((item) => item.kind === kind && s.members.has(item.i)), colors.ink)
    }
    if (sheet) element.dataset.ready = '1'
  }

  function tick(now: number) {
    frame = 0
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0
    last = now
    const s = scene.current
    let moving = false
    if (morph.length) {
      const t = clamp((now - morph.start) / morph.length, 0, 1)
      const e = morph.ease(t)
      for (let j = 0; j < pos.length; j++) pos[j] = from[j] + (to[j] - from[j]) * e
      if (t >= 1) morph.length = 0
      moving = true
    }
    if (tween) {
      const t = clamp((now - tween.start) / 700, 0, 1)
      const e = easeInOut(t)
      cam.yaw = tween.from.yaw + (tween.to.yaw - tween.from.yaw) * e
      cam.pitch = tween.from.pitch + (tween.to.pitch - tween.from.pitch) * e
      cam.zoom = tween.from.zoom + (tween.to.zoom - tween.from.zoom) * e
      if (t >= 1) tween = null
      moving = true
    } else if (velocity.yaw || velocity.pitch) {
      cam.yaw += velocity.yaw * dt
      cam.pitch = clamp(cam.pitch + velocity.pitch * dt, -PITCH, PITCH)
      const keep = Math.exp(-dt * 3.5)
      velocity.yaw *= keep
      velocity.pitch *= keep
      if (Math.abs(velocity.yaw) < 0.01 && Math.abs(velocity.pitch) < 0.01) velocity.yaw = velocity.pitch = 0
      moving = true
    } else if (s?.spin && !pointerInside && !s.hover && now - touchedAt > IDLE) {
      cam.yaw += SPIN * dt
      moving = dt > 0
    }
    if (moving || dirty) {
      dirty = false
      paint()
    }
    // keep going while anything moves, and while it may start turning by itself again
    if (visible && (moving || s?.spin)) frame = requestAnimationFrame(tick)
    else last = 0
  }
  const kick = () => {
    if (!frame && visible) frame = requestAnimationFrame(tick)
  }
  const redraw = () => {
    dirty = true
    // a hidden page gets no animation frames, so it is drawn at once (for a screenshot, say)
    if (document.hidden) paint()
    else kick()
  }
  const touched = () => {
    touchedAt = performance.now()
  }

  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width
    height = entry.contentRect.height
    ratio = Math.min(devicePixelRatio || 1, 2)
    element.width = Math.round(width * ratio)
    element.height = Math.round(height * ratio)
    dirty = true
    paint() // at once, so the resized canvas is never shown blank
  })
  resize.observe(element)
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) redraw()
  })
  seen.observe(element)
  // light or dark: the sprites are drawn in the theme's colours
  const theme = new MutationObserver(() => {
    colors = readColors(element)
    sprites()
    redraw()
  })
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  // Ctrl + scroll, which is also a pinch on a trackpad, zooms; plain scrolling still scrolls the page
  const wheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    view.zoom(Math.exp(-event.deltaY * 0.01))
  }
  // Safari reports a trackpad pinch as gesture events instead
  let gestureZoom = 1
  const gestureStart = (event: Event) => {
    event.preventDefault()
    gestureZoom = cam.zoom
  }
  const gestureChange = (event: Event) => {
    event.preventDefault()
    view.zoom((gestureZoom * (event as Event & { scale: number }).scale) / cam.zoom)
  }
  element.addEventListener('wheel', wheel, { passive: false })
  element.addEventListener('gesturestart', gestureStart)
  element.addEventListener('gesturechange', gestureChange)

  const view: View = {
    redraw,
    place(photo, text) {
      for (let i = 0; i < n; i++) {
        to.set(photo[i], i * 3)
        to.set(text[i], (n + i) * 3)
      }
      if (calm()) {
        pos.set(to)
        morph.length = 0
      } else {
        // the first time the points fly out from the centre; a new model moves them to their new places
        if (placed) from.set(pos)
        else from.fill(0)
        morph = { start: performance.now(), length: placed ? 900 : 1500, ease: placed ? easeInOut : easeOut }
      }
      placed = true
      redraw()
    },
    pick(x, y) {
      for (let j = drawn.length - 1; j >= 0; j--) {
        const item = drawn[j]
        const half = Math.max(item.size / 2, HIT)
        if (Math.abs(x - item.x) <= half && Math.abs(y - item.y) <= half) {
          return { i: item.i, kind: item.kind, x: item.x / width, y: item.y / height }
        }
      }
      return null
    },
    turn(yaw, pitch) {
      tween = null
      cam.yaw += yaw
      cam.pitch = clamp(cam.pitch + pitch, -PITCH, PITCH)
      touched()
      redraw()
    },
    fling(yaw, pitch) {
      // a drag let go keeps turning for a moment, unless the visitor asks for reduced motion
      const keep = calm() ? 0 : 1
      velocity.yaw = yaw * keep
      velocity.pitch = pitch * keep
      touched()
      kick()
    },
    zoom(factor) {
      tween = null
      cam.zoom = clamp(cam.zoom * factor, ...ZOOM)
      touched()
      redraw()
    },
    reset() {
      velocity.yaw = velocity.pitch = 0
      // back the short way round
      const turns = Math.round((cam.yaw - START.yaw) / (Math.PI * 2))
      const target = { ...START, yaw: START.yaw + turns * Math.PI * 2 }
      if (calm()) Object.assign(cam, target)
      else tween = { start: performance.now(), from: { ...cam }, to: target }
      redraw()
    },
    inside(yes) {
      pointerInside = yes
      kick()
    },
  }

  const stop = () => {
    cancelAnimationFrame(frame)
    resize.disconnect()
    seen.disconnect()
    theme.disconnect()
    element.removeEventListener('wheel', wheel)
    element.removeEventListener('gesturestart', gestureStart)
    element.removeEventListener('gesturechange', gestureChange)
    image.onload = null
  }
  return { view, stop }
}

function Tool({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="grid size-9 place-items-center rounded-full bg-card text-ink-2 elev-card transition hover:text-ink"
    >
      {children}
    </button>
  )
}

type Gesture = { id: number; x: number; y: number; startX: number; startY: number; at: number; moved: boolean; yaw: number; pitch: number }

export function Space3D({ space, model, show, marked }: { space: Space; model: string; show: Show; marked: string | null }) {
  const { t, name } = useT()
  const navigate = useNavigate()
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<View | null>(null)
  const scene = useRef<Scene | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef(0)
  const [hover, setHover] = useState<Hover | null>(null)
  const [spin, setSpin] = useState(() => !calm())
  const layout = space.models[model]

  const active = hover ? space.recipes[hover.i].dish : marked
  const members = useMemo(
    () => new Set(active ? space.recipes.flatMap((r, i) => (r.dish === active ? [i] : [])) : []),
    [active, space.recipes],
  )
  const markedRecipe = marked ? space.recipes.find((r) => r.dish === marked) : undefined
  const markedName = markedRecipe ? name(markedRecipe) : null

  // the drawing reads these on its next frame; declared first, so the view below finds them on its first frame
  useEffect(() => {
    scene.current = { show, members, hover, spin, marked: markedName, labels: { photo: t.space.photo, text: t.space.text } }
    view.current?.redraw()
  })

  useEffect(() => {
    const { view: created, stop } = createView(canvas.current!, space, scene)
    view.current = created
    return () => {
      stop()
      view.current = null
    }
  }, [space])

  useEffect(() => {
    view.current?.place(layout.photo3, layout.text3)
    setHover(null)
  }, [layout])
  useEffect(() => setHover(null), [show])

  const local = (event: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect()
    return [event.clientX - box.left, event.clientY - box.top] as const
  }
  const same = (a: Hover | null, b: Hover | null) => a?.i === b?.i && a?.kind === b?.kind
  const open = (hit: Hover) => {
    const recipe = space.recipes[hit.i]
    navigate(`/dish/${recipe.dish}?r=${recipe.id}`)
  }
  const pair = () => {
    const [a, b] = [...touches.current.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId) // keep the drag when the pointer leaves the canvas
    } catch {}
    touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    view.current?.fling(0, 0)
    if (touches.current.size === 2) {
      pinch.current = pair()
      gesture.current = null
      return
    }
    const { clientX: x, clientY: y } = event
    gesture.current = { id: event.pointerId, x, y, startX: x, startY: y, at: event.timeStamp, moved: false, yaw: 0, pitch: 0 }
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (touches.current.has(event.pointerId)) touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (touches.current.size === 2 && pinch.current) {
      const distance = pair()
      view.current?.zoom(distance / pinch.current)
      pinch.current = distance
      return
    }
    const drag = gesture.current
    if (drag && drag.id === event.pointerId) {
      if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) {
        drag.moved = true
        setHover(null)
      }
      if (drag.moved) {
        const yaw = (event.clientX - drag.x) * TURN
        const pitch = (event.clientY - drag.y) * TURN
        view.current?.turn(yaw, pitch)
        // how fast it was turning when let go, for the spin it keeps
        const dt = Math.max((event.timeStamp - drag.at) / 1000, 0.008)
        drag.yaw = 0.7 * (yaw / dt) + 0.3 * drag.yaw
        drag.pitch = 0.7 * (pitch / dt) + 0.3 * drag.pitch
      }
      drag.x = event.clientX
      drag.y = event.clientY
      drag.at = event.timeStamp
      return
    }
    if (event.pointerType === 'touch') return
    const [x, y] = local(event)
    const hit = view.current?.pick(x, y) ?? null
    setHover((current) => (same(current, hit) ? current : hit))
  }

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    touches.current.delete(event.pointerId)
    if (touches.current.size < 2) pinch.current = 0
    const drag = gesture.current
    if (!drag || drag.id !== event.pointerId) return
    gesture.current = null
    if (drag.moved) {
      const held = event.timeStamp - drag.at > 80 // stopped before letting go
      view.current?.fling(held ? 0 : clamp(drag.yaw, -6, 6), held ? 0 : clamp(drag.pitch, -6, 6))
      return
    }
    const [x, y] = local(event)
    const hit = view.current?.pick(x, y) ?? null
    // a finger has no hover: the first tap shows the card, a second tap on the same point opens it
    if (event.pointerType === 'touch' && !same(hit, hover)) setHover(hit)
    else if (hit) open(hit)
  }

  const onPointerCancel = (event: PointerEvent<HTMLCanvasElement>) => {
    touches.current.delete(event.pointerId)
    pinch.current = 0
    gesture.current = null
  }

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const v = view.current
    if (!v) return
    const turns: Record<string, [number, number]> = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }
    if (turns[event.key]) v.turn(...turns[event.key])
    else if (event.key === '+' || event.key === '=') v.zoom(1.2)
    else if (event.key === '-' || event.key === '_') v.zoom(1 / 1.2)
    else if (event.key === '0') v.reset()
    else if (event.key === 'Escape') setHover(null)
    else return
    event.preventDefault()
  }

  const recipe = hover ? space.recipes[hover.i] : null
  return (
    <div className="relative aspect-[4/3] w-full md:aspect-[1000/620]">
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label={t.space.chartLabel3d(layout.label)}
        className={cn(
          'absolute inset-0 size-full touch-none select-none rounded-tile outline-none focus-visible:ring-2 focus-visible:ring-ink-3',
          hover ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerEnter={(event) => event.pointerType === 'mouse' && view.current?.inside(true)}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') view.current?.inside(false)
          if (event.pointerType !== 'touch') setHover(null)
        }}
        onKeyDown={onKeyDown}
      />
      <div className="absolute right-0 top-0 flex flex-col gap-1.5">
        <Tool label={t.space.zoomIn} onClick={() => view.current?.zoom(1.25)}><Plus size={16} /></Tool>
        <Tool label={t.space.zoomOut} onClick={() => view.current?.zoom(0.8)}><Minus size={16} /></Tool>
        <Tool label={t.space.reset} onClick={() => view.current?.reset()}><House size={15} /></Tool>
        <Tool label={t.space.spin} pressed={spin} onClick={() => setSpin((on) => !on)}>
          {spin ? <Pause size={15} /> : <Play size={15} />}
        </Tool>
      </div>
      {hover && recipe && <PointTip recipe={recipe} kind={hover.kind} left={hover.x} top={hover.y} gap={18} />}
    </div>
  )
}
