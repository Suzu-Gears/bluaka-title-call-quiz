import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { formatLedger, LEDGER_FILE, OVERRIDES_FILE, type Data } from './ledger'
import { fetchProduction, pushLedger } from './production'
import { dataOf, student } from './testData'

const home = process.cwd()
const aru = student({ id: 10000 })
const mami = student({ id: 20065, name: 'マミ', clips: [] })
const data = dataOf([aru])
let root: string

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' }).trimEnd()

const commit = ({ ledger, overrides }: Data, message: string) => {
  mkdirSync('data', { recursive: true })
  writeFileSync(LEDGER_FILE, formatLedger(ledger))
  writeFileSync(OVERRIDES_FILE, JSON.stringify(overrides))
  git('add', '.')
  git('commit', '--quiet', '--message', message)
}

/** GitHub の代わりの置き場所と、develop にいる手元。 */
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'production-test-'))
  for (const who of ['AUTHOR', 'COMMITTER']) {
    vi.stubEnv(`GIT_${who}_NAME`, '試し')
    vi.stubEnv(`GIT_${who}_EMAIL`, 'test@example.test')
  }
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null')
  git('init', '--quiet', '--bare', join(root, 'github'))
  git('init', '--quiet', '--initial-branch=production', join(root, 'here'))
  process.chdir(join(root, 'here'))
  git('remote', 'add', 'origin', join(root, 'github'))
  writeFileSync('README.md', '読む')
  commit(data, '初め')
  git('push', '--quiet', 'origin', 'production')
  git('switch', '--quiet', '--create', 'develop')
})

afterEach(() => {
  process.chdir(home)
  rmSync(root, { recursive: true })
  vi.unstubAllEnvs()
})

it('手元のブランチ・作業中のファイル・index を変えずに、目録だけを替えて push する', () => {
  commit(dataOf([]), '手元だけの目録')
  writeFileSync('README.md', '書きかけ')
  writeFileSync('memo.txt', '未追跡')
  git('add', 'README.md')
  const before = [git('status', '--porcelain'), git('rev-parse', 'HEAD')]
  const ledgerHere = readFileSync(LEDGER_FILE, 'utf8')

  const production = fetchProduction()
  expect(production.data).toEqual(data)
  const { ledger } = dataOf([aru, mami])
  pushLedger(production.commit, ledger, 'data: マミを追加\n\n- マミ\n')

  expect(fetchProduction().data.ledger).toEqual(ledger)
  expect(git('diff', '--name-only', production.commit, 'FETCH_HEAD')).toBe(
    LEDGER_FILE,
  )
  expect(git('show', `FETCH_HEAD:${LEDGER_FILE}`)).toBe(
    formatLedger(ledger).trimEnd(),
  )
  expect(git('log', '--format=%s', 'FETCH_HEAD')).toBe('data: マミを追加\n初め')
  expect([git('status', '--porcelain'), git('rev-parse', 'HEAD')]).toEqual(
    before,
  )
  expect(readFileSync(LEDGER_FILE, 'utf8')).toBe(ledgerHere)
})

it('読んだ後に誰かが push していたら、上書きせずに失敗する', () => {
  const { commit: old } = fetchProduction()
  git('switch', '--quiet', 'production')
  commit(dataOf([aru], { withhold: [10000] }), '公開を止める')
  git('push', '--quiet', 'origin', 'production')

  expect(() => pushLedger(old, dataOf([aru, mami]).ledger, 'data: x')).toThrow(
    'push できませんでした',
  )
  expect(fetchProduction().data.overrides.withhold).toEqual([10000])
})

it('読めない形になる目録は push しない', () => {
  const { commit: old } = fetchProduction()
  expect(() => pushLedger(old, dataOf([aru, aru]).ledger, 'data: x')).toThrow(
    '2 回出てきます',
  )
  expect(fetchProduction().commit).toBe(old)
})

it('data/ の書き間違いは、ファイルの名前を添えて知らせる', () => {
  writeFileSync(OVERRIDES_FILE, '{')
  git('commit', '--quiet', '--all', '--message', '書き間違い')
  git('push', '--quiet', 'origin', 'HEAD:production')
  expect(() => fetchProduction()).toThrow(OVERRIDES_FILE)
})
