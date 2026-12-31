import { Button } from './Button'
import { cx } from './cx'
import { FilterIcon, SearchIcon, SortIcon } from './icons'
import css from './RosterTools.module.css'

type Props = {
  /** 検索欄を開いているか */
  searching: boolean
  onSearch: () => void
  /** 絞り込んでいるか */
  filtered: boolean
  onFilter: () => void
  /** いまの並べ方の名前。押すたびに次の並べ方へ替える */
  sort: string
  onSort: () => void
  descending: boolean
  onTurn: () => void
}

/** 生徒リストの帯に置く、検索・フィルター・並べ替えのボタン。 */
export const RosterTools = ({
  searching,
  onSearch,
  filtered,
  onFilter,
  sort,
  onSort,
  descending,
  onTurn,
}: Props) => (
  <div className={css.tools}>
    <Button
      variant="plain"
      on={searching}
      aria-label="検索"
      aria-expanded={searching}
      onClick={onSearch}
    >
      <SearchIcon width="1.625rem" className={cx(!searching && css.icon)} />
    </Button>
    <Button
      variant="plain"
      on={filtered}
      aria-label={filtered ? 'フィルター（使用中）' : 'フィルター'}
      aria-haspopup="dialog"
      onClick={onFilter}
    >
      <FilterIcon width="1.625rem" className={cx(!filtered && css.icon)} />
    </Button>
    <div className={css.sort}>
      <Button variant="plain" aria-label={`並べ替え ${sort}`} onClick={onSort}>
        {sort}
      </Button>
    </div>
    <Button
      variant="plain"
      aria-label={descending ? '降順' : '昇順'}
      onClick={onTurn}
    >
      <SortIcon
        className={css.bars}
        arrowClassName={cx(css.arrow, !descending && css.up)}
      />
    </Button>
  </div>
)
