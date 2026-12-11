import { useT } from '../i18n'

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="9" className="fill-accent" />
      <path d="M6 15.5h20a10 10 0 0 1-20 0Z" fill="#fff" />
      <path d="M12.5 27h7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M11 5.5c1.1 1 1.1 2.3 0 3.3s-1.1 2.3 0 3.3M16 4.5c1.1 1 1.1 2.3 0 3.3s-1.1 2.3 0 3.3M21 5.5c1.1 1 1.1 2.3 0 3.3s-1.1 2.3 0 3.3" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function Logo() {
  const { t } = useT()
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-extrabold tracking-tight">{t.brand}</span>
        <span className="mt-1 hidden text-[11px] font-medium text-ink-3 sm:block">{t.brandSub}</span>
      </span>
    </span>
  )
}
