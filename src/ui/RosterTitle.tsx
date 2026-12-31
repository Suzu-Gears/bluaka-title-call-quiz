import css from './RosterTitle.module.css'

/**
 * 生徒リストの帯の左に出す見出し。縦向きのスマートフォンでは出さない。すぐ上の
 * タブと同じ言葉なので、読み上げからは外す。
 */
export const RosterTitle = () => (
  <p aria-hidden className={css.title}>
    <svg viewBox="0 0 41 52" height="2.75rem" fill="none">
      {/* 青い台、後ろの紙、手前の紙 */}
      <path
        d="M14 1.2 37 9.2q3 1 2.6 3.8L35 48.5q-.6 3.3-3.8 2.2L7.5 42.6q-2.9-1.2-2.5-4.1L10 4q.8-3.7 4-2.8z"
        fill="#1f78d6"
        stroke="#1b4c8c"
      />
      <path
        d="m14 3.5 21.7 7.5q1.5.6 1.3 2.2l-4.3 33q-.3 1.7-2 1.2L20 43.5z"
        fill="#43b3fb"
      />
      <path d="m34.5 13-3.6 33.3-4-1z" fill="var(--ba-white)" />
      <path
        d="m10 3.8 23.6 6.8q2.2.7 1.8 2.8Q32.5 30 27.6 44q-.6 1.9-2.4 1.2L2 36.3q-1.8-.8-1-2.4Q8.5 20 10 3.8z"
        fill="var(--ba-white)"
        stroke="#3f638c"
        strokeWidth=".8"
      />
      <path d="m14.8 8.3 13.1 4.6L24.2 28l-13.1-4.6z" fill="#2ba5f7" />
      <g fill="var(--ba-white)">
        <circle cx="19.9" cy="16" r="2.7" />
        <path d="M13.9 22.9q1.5-4.3 4.9-4.5 3.4 1.2 3.1 7z" />
      </g>
      <path
        d="m6.6 26.7 19.7 7.1M5.9 29.5l19.6 7.2M5 32.3l11.8 4.3"
        stroke="#2b86dc"
        strokeWidth="1.1"
      />
      <g strokeLinecap="round">
        <path d="m17.2 5.3 8.8 3" stroke="#3f638c" strokeWidth="4" />
        <path d="m17.2 5.3 8.8 3" stroke="#e4f4fd" strokeWidth="2.6" />
      </g>
    </svg>
    {/* 白い縁を字の下に敷く指定は、古い Chrome では SVG の字にだけ効く */}
    <svg viewBox="0 0 114 44" height="2.75rem" className={css.text}>
      <text x="2" y="30" fontSize="22" strokeWidth="4" strokeLinejoin="round">
        生徒リスト
      </text>
    </svg>
  </p>
)
