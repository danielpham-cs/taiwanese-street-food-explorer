// The logo's frame in small: a row of dots with a seal-red star in it, under the big headings.
import { cn } from '../lib/cn'

/** A four-pointed star with its sides curved in, as round the logo. */
export const starPath = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`

const dots = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => <circle key={from + i * 9} cx={from + i * 9} cy={6} r={1.5} />)

/** `center` puts the star in the middle of the row, for a centred heading; otherwise the star leads it. */
export function Ornament({ center, className }: { center?: boolean; className?: string }) {
  const width = center ? 150 : 104
  return (
    <svg aria-hidden="true" width={width} height={12} viewBox={`0 0 ${width} 12`} className={cn('block shrink-0 print:hidden', center && 'mx-auto', className)}>
      <g className="fill-ink-3">{center ? [...dots(4, 7), ...dots(92, 7)] : dots(20, 10)}</g>
      <path className="fill-accent" d={starPath(center ? 75 : 6, 6, 6)} />
    </svg>
  )
}

/** The star alone, before a card's heading. */
export function Star({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className={cn('size-3.5 shrink-0 fill-accent print:hidden', className)}>
      <path d={starPath(6, 6, 6)} />
    </svg>
  )
}
