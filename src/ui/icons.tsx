import type { SVGProps } from 'react'

/**
 * 絵柄。色は currentColor、大きさは置く側の CSS で決める。
 * 意味は押す部品の名前(aria-label など)で伝えるので、読み上げからは外す。
 */
type IconProps = Omit<SVGProps<SVGSVGElement>, 'children' | 'viewBox'>

const line = {
  'aria-hidden': true,
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

export const BackIcon = (props: IconProps) => (
  <svg viewBox="0 0 28 22" width="28" strokeWidth="2.5" {...line} {...props}>
    <path d="M26.5 11H2M11 2 2 11l9 9" />
  </svg>
)

const GEAR_TEETH = [0, 45, 90, 135, 180, 225, 270, 315]

export const GearIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" width="24" {...line} strokeLinecap="butt" {...props}>
    <circle cx="12" cy="12" r="6" strokeWidth="4.5" />
    <g strokeWidth="5">
      {GEAR_TEETH.map((angle) => (
        <path key={angle} d="M12 .8v3.4" transform={`rotate(${angle} 12 12)`} />
      ))}
    </g>
  </svg>
)

export const PlayIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width="36"
    fill="currentColor"
    aria-hidden
    {...props}
  >
    <path d="m8 4 13 8-13 8z" />
  </svg>
)

export const StopIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width="36"
    fill="currentColor"
    aria-hidden
    {...props}
  >
    <path d="M5.5 5.5h13v13h-13z" />
  </svg>
)

export const RetryIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" width="36" strokeWidth="2.5" {...line} {...props}>
    <path d="M19 12a7 7 0 1 1-2.1-5M19.5 3v4.5H15" />
  </svg>
)

export const SearchIcon = (props: IconProps) => (
  <svg viewBox="0 0 22 22" width="22" strokeWidth="3" {...line} {...props}>
    <circle cx="9" cy="9" r="6.5" />
    <path d="m14 14 6 6" />
  </svg>
)

export const CloseIcon = (props: IconProps) => (
  <svg viewBox="0 0 22 22" width="22" strokeWidth="2.5" {...line} {...props}>
    <path d="m2 2 18 18M20 2 2 20" />
  </svg>
)

export const MinusIcon = (props: IconProps) => (
  <svg viewBox="0 0 22 22" width="22" strokeWidth="3" {...line} {...props}>
    <path d="M3 11h16" />
  </svg>
)

export const PlusIcon = (props: IconProps) => (
  <svg viewBox="0 0 22 22" width="22" strokeWidth="3" {...line} {...props}>
    <path d="M3 11h16M11 3v16" />
  </svg>
)

export const ChevronIcon = (props: IconProps) => (
  <svg viewBox="0 0 12 20" width="12" strokeWidth="3" {...line} {...props}>
    <path d="m2 2 8 8-8 8" />
  </svg>
)

/** 正解の ○ */
export const CorrectIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" width="24" strokeWidth="4" {...line} {...props}>
    <circle cx="12" cy="12" r="8" />
  </svg>
)

/** 不正解の × */
export const WrongIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" width="24" strokeWidth="4.5" {...line} {...props}>
    <path d="m4 4 16 16M20 4 4 20" />
  </svg>
)

/** 目標の星。地とふちの色は CSS の fill と stroke で決める */
export const StarIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" width="20" strokeWidth="1.5" {...line} {...props}>
    <path d="m12 2 3 6.5 7 .9-5.2 4.9 1.4 7-6.2-3.5-6.2 3.5 1.4-7L2 9.4l7-.9z" />
  </svg>
)
