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
  <svg
    viewBox="0 0 28 22"
    width="1.75rem"
    strokeWidth="2.5"
    {...line}
    {...props}
  >
    <path d="M26.5 11H2M11 2 2 11l9 9" />
  </svg>
)

const GEAR_TEETH = [0, 45, 90, 135, 180, 225, 270, 315]

export const GearIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width="1.5rem"
    {...line}
    strokeLinecap="butt"
    {...props}
  >
    <circle cx="12" cy="12" r="6" strokeWidth="4.5" />
    <g strokeWidth="5">
      {GEAR_TEETH.map((angle) => (
        <path key={angle} d="M12 .8v3.4" transform={`rotate(${angle} 12 12)`} />
      ))}
    </g>
  </svg>
)

/** 三角は左が重いので、幅の真ん中と重心の間を、枠の真ん中に合わせる。 */
export const PlayIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width="2.25rem"
    fill="currentColor"
    aria-hidden
    {...props}
  >
    <path d="m6.8 4 13 8-13 8z" />
  </svg>
)

export const StopIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width="2.25rem"
    fill="currentColor"
    aria-hidden
    {...props}
  >
    <path d="M5.5 5.5h13v13h-13z" />
  </svg>
)

export const RetryIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width="2.25rem"
    fill="currentColor"
    aria-hidden
    {...props}
  >
    <path
      d="M12.7 19.4h-1.5a7.5 7.5 0 1 1 7-10.1"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.6"
    />
    <path
      d="m14.2 10.9 7.8-3.4-2.2 6.4z"
      stroke="currentColor"
      strokeWidth=".8"
      strokeLinejoin="round"
    />
  </svg>
)

export const SwapIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 14 12"
    width="0.875rem"
    strokeWidth="1.7"
    {...line}
    {...props}
  >
    <path d="M1 3.5h12M10.5 1 13 3.5 10.5 6M13 8.5H1M3.5 6 1 8.5 3.5 11" />
  </svg>
)

export const SearchIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 22 22"
    width="1.375rem"
    strokeWidth="2.2"
    {...line}
    {...props}
  >
    <circle cx="8.2" cy="8.2" r="6.1" />
    <path d="m12.5 12.5 2 2" />
    <path d="m15.6 15.6 3.2 3.2" strokeWidth="4" strokeLinecap="square" />
  </svg>
)

/** 漏斗。先は斜めに切れている。 */
export const FilterIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 22 22"
    width="1.375rem"
    {...line}
    fill="currentColor"
    {...props}
  >
    <path d="M2.5 2.5h17l-6.4 9.6v4.2l-3.9 3.1v-7.3z" />
  </svg>
)

/** 並べる向き。3本線の右の矢印だけを、CSS から色を変えて裏返せる。 */
export const SortIcon = ({
  arrowClassName,
  ...props
}: IconProps & { arrowClassName?: string }) => (
  <svg
    viewBox="0 -1 34 18"
    width="2.5rem"
    fill="currentColor"
    aria-hidden
    {...props}
  >
    <path d="M0 0h18.4v3.2H0zM0 6.4h18.4v3.2H0zM0 12.8h18.4V16H0z" />
    <path
      className={arrowClassName}
      d="M27.2 0h2.6v10.4h4L28.5 16l-5.3-5.6h4z"
    />
  </svg>
)

export const CloseIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 22 22"
    width="1.375rem"
    strokeWidth="2.5"
    {...line}
    {...props}
  >
    <path d="m2 2 18 18M20 2 2 20" />
  </svg>
)

/** ゲームで題の横に付く「？」。 */
export const HelpIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" width="1.125rem" aria-hidden fill="none" {...props}>
    <rect width="24" height="24" rx="4" fill="currentColor" />
    <path
      d="M8.7 10.1c0-2.1 1.3-3.1 3.3-3.1s3.3 1 3.3 2.7c0 2.5-3.3 2.2-3.3 4.9"
      stroke="var(--ba-white)"
      strokeWidth="2.7"
    />
    <path d="M10.6 15.9h2.8v2.7h-2.8z" fill="var(--ba-white)" />
  </svg>
)

export const MinusIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 22 22"
    width="1.375rem"
    strokeWidth="3"
    {...line}
    {...props}
  >
    <path d="M3 11h16" />
  </svg>
)

export const PlusIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 22 22"
    width="1.375rem"
    strokeWidth="3"
    {...line}
    {...props}
  >
    <path d="M3 11h16M11 3v16" />
  </svg>
)

export const ChevronIcon = (props: IconProps) => (
  <svg viewBox="0 0 12 20" width="0.75rem" strokeWidth="3" {...line} {...props}>
    <path d="m2 2 8 8-8 8" />
  </svg>
)

/** 正解の ○ */
export const CorrectIcon = (props: IconProps) => (
  <svg viewBox="0 0 24 24" width="1.5rem" strokeWidth="4" {...line} {...props}>
    <circle cx="12" cy="12" r="8" />
  </svg>
)

/** 不正解の × */
export const WrongIcon = (props: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width="1.5rem"
    strokeWidth="4.5"
    {...line}
    {...props}
  >
    <path d="m4 4 16 16M20 4 4 20" />
  </svg>
)

/** 目標の星。地とふちの色は CSS の fill と stroke で決める */
