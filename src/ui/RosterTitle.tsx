import css from './RosterTitle.module.css'

/**
 * 生徒リストの帯の左に出す見出し。幅の広い画面でだけ見える。すぐ上のタブと
 * 同じ言葉なので、読み上げからは外す。
 */
export const RosterTitle = () => (
  <p aria-hidden className={css.title}>
    <svg viewBox="0 0 36 46" width="32">
      <g strokeLinejoin="round">
        <path
          d="M2.5 8.5 5.5 44 34 41.5V5H9.5V4a2.2 2.2 0 0 0-4.4 0v4z"
          fill="var(--ba-white)"
          stroke="var(--ba-white)"
          strokeWidth="3.5"
        />
        <path
          d="M2.5 8.5 5.5 44 34 41.5 20 8z"
          fill="#5d7d9b"
          stroke="var(--ba-navy-head)"
        />
        <path
          d="M6 5h28v36H6z"
          fill="var(--ba-white)"
          stroke="var(--ba-navy-head)"
        />
      </g>
      <path d="M8.5 8.5H20V20H8.5z" fill="#2ab6f4" />
      <g fill="var(--ba-white)">
        <circle cx="14.3" cy="12.7" r="2.3" />
        <path d="M10.3 18.5c0-2.3 1.7-3.5 4-3.5s4 1.2 4 3.5z" />
      </g>
      <path
        d="M22.5 10h8.5M22.5 12.7h8.5M22.5 15.4h8.5M22.5 18.1h8.5"
        stroke="#9fb9d6"
        strokeWidth="1.2"
      />
      <path d="M8.5 23h22.5v6H8.5z" fill="#a9c8e8" />
      <path d="M8.5 31h22.5v6H8.5z" fill="#1cc4fd" />
      <path
        d="M9.5 11.5 8.5 4a1.3 1.3 0 0 0-2.7.3l.9 5.7"
        fill="none"
        stroke="#1d66b8"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
    {/* 白い縁を字の下に敷く指定は、古い Chrome では SVG の字にだけ効く */}
    <svg width="114" height="44" className={css.text}>
      <text x="2" y="30">
        生徒リスト
      </text>
    </svg>
  </p>
)
