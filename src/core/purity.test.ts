import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const files = readdirSync(import.meta.dirname).filter(
  (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
)

it.each(files)('%s は、画面・保存・通信・時計・乱数に触れない', (name) => {
  const source = readFileSync(`${import.meta.dirname}/${name}`, 'utf8')
  const imports = [...source.matchAll(/from '([^']+)'/g)].map(
    ([, from]) => from,
  )
  expect(imports.filter((from) => !from.startsWith('./'))).toEqual([])
  expect(source).not.toMatch(
    /\b(document|window|navigator|location|localStorage|fetch|Date|Math\.random|crypto)\b/,
  )
})
