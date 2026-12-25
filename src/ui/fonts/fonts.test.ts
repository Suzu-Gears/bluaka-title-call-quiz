import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const css = readFileSync('src/ui/fonts/fonts.css', 'utf8')

const parseRanges = (text: string): [number, number][] =>
  [...text.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)].map(
    ([, from, to = from]) => [parseInt(from, 16), parseInt(to, 16)],
  )

const faces = [...css.matchAll(/url\('([^']+)'\)[^}]*unicode-range:([^;]+);/g)]
const core = parseRanges(faces.at(-1)?.[2] ?? '')

const isKanji = (char: string) => /\p{Script=Han}/u.test(char) && char !== '々'
const inCore = (char: string) => {
  const code = char.codePointAt(0) ?? 0
  return core.some(([from, to]) => from <= code && code <= to)
}

/** コメントと試験を除いた、画面に出る字の候補。 */
const sourceText = (dir: string): string =>
  readdirSync(dir)
    .map((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return sourceText(path)
      if (!/(?<!\.test)\.tsx?$/.test(name)) return ''
      return readFileSync(path, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|\s)\/\/.*$/gm, '')
    })
    .join('')

describe('フォント', () => {
  it('最初に読むフォント(core)が、一番後ろに書かれている', () => {
    expect(faces.length).toBeGreaterThan(1)
    expect(faces.at(-1)?.[1]).toBe('./mplus-rounded-core.woff2')
  })

  // 足りないときは tools/build-fonts.py を実行する
  it('UI で使う漢字は、最初に読むフォントに入っている', () => {
    const missing = new Set(
      ['core', 'platform', 'screens', 'state', 'ui']
        .flatMap((dir) => [...sourceText(`src/${dir}`)])
        .filter((char) => isKanji(char) && !inCore(char)),
    )
    expect([...missing].join('')).toBe('')
  })
})
