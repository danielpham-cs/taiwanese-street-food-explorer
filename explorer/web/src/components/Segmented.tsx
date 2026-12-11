import { cn } from '../lib/cn'

/** A choice between two or three views. */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div className="flex shrink-0 rounded-full bg-fill p-0.5">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          aria-pressed={value === key}
          className={cn(
            'h-8 rounded-full px-3.5 text-[13px] font-semibold transition',
            value === key ? 'bg-card text-ink elev-card' : 'text-ink-2 hover:text-ink',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
