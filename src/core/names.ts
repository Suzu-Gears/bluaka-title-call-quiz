import { sortByName, type Student } from './catalog'

/** 全角と半角、大文字と小文字、ひらがなとカタカナ、括弧や記号の違いを無くす。 */
const foldName = (value: string): string =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (char) =>
      // カタカナは、ひらがなの 0x60 後ろに同じ順で並んでいる
      String.fromCharCode(char.charCodeAt(0) + 0x60),
    )
    .replace(/[^\p{L}\p{N}]/gu, '')

export interface NameIndex {
  /** 入力がどの生徒の名前か。読みや以前の名前でもよい。 */
  find: (input: string) => Student | undefined
  /**
   * 名前に入力を含む生徒。頭が合うものを先に、あとは五十音順。
   * 探せる字が無ければ null。
   */
  search: (input: string) => Student[] | null
  /** 入力の途中で出す候補。search の先頭の 8 人まで。 */
  suggest: (input: string) => Student[]
}

export const indexNames = (students: readonly Student[]): NameIndex => {
  const rows = sortByName(students).map((student) => ({
    student,
    name: foldName(student.name),
    others: [student.reading ?? [], student.formerNames ?? []]
      .flat()
      .map(foldName),
  }))
  // 後から入れた方が残る。今の名前を最後に入れて優先する
  const exact = new Map([
    ...rows.flatMap(({ student, others }) =>
      others.map((key) => [key, student] as const),
    ),
    ...rows.map(({ student, name }) => [name, student] as const),
  ])
  const search = (input: string): Student[] | null => {
    // ローマ字入力の途中の字（「あｋ」の「ｋ」）は無視する
    const query = foldName(input).replace(/[a-z]+$/, '')
    if (!query) {
      return null
    }
    const matching = (test: (key: string) => boolean) =>
      rows
        .filter(({ name, others }) => [name, ...others].some(test))
        .map(({ student }) => student)
    return [
      ...new Set([
        ...matching((key) => key.startsWith(query)),
        ...matching((key) => key.includes(query)),
      ]),
    ]
  }
  return {
    find: (input) => {
      const key = foldName(input)
      // ローマ字入力では、終わりの「ん」が「n」のまま届くことがある
      return exact.get(key) ?? exact.get(key.replace(/n$/, 'ン'))
    },
    search,
    suggest: (input) => (search(input) ?? []).slice(0, 8),
  }
}
