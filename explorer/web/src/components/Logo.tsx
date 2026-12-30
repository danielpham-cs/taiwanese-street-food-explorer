// The logo is a drawing (brand/logo.webp is the full-size original); the header shows it small.
import logo from '../assets/logo.webp'
import { useT } from '../i18n'

export function LogoMark({ size = 40 }: { size?: number }) {
  return <img src={logo} width={size} height={size} alt="" aria-hidden="true" className="shrink-0 rounded-full" />
}

export function Logo() {
  const { t } = useT()
  return (
    <span className="flex items-center gap-2 sm:gap-2.5">
      <LogoMark size={36} />
      <span className="flex flex-col leading-none">
        <span className="whitespace-nowrap font-display text-[16px] sm:text-[18px]">{t.brand}</span>
        <span className="mt-1 hidden text-[11px] font-medium text-ink-3 sm:block">{t.brandSub}</span>
      </span>
    </span>
  )
}
