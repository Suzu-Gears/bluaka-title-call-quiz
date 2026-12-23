import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  formatLedger,
  LEDGER_FILE,
  OVERRIDES_FILE,
  parseData,
  parseLedger,
  type Data,
  type Ledger,
} from './ledger'

/**
 * 公開しているブランチの data/ を読み書きする。
 * 手元のブランチにも作業中のファイルにも触らないので、いつでも動かせる。
 */

const BRANCH = 'production'

const git = (
  args: string[],
  { input, index }: { input?: string; index?: string } = {},
): string => {
  try {
    return execFileSync('git', args, {
      input,
      encoding: 'utf8',
      stdio: 'pipe',
      env: { ...process.env, ...(index && { GIT_INDEX_FILE: index }) },
    }).trimEnd()
  } catch (error) {
    const { stderr } = error as { stderr?: string }
    throw new Error(`git ${args[0]} が失敗しました: ${stderr || String(error)}`)
  }
}

export interface Production {
  /** 読んだコミット。 */
  commit: string
  data: Data
}

export const fetchProduction = (): Production => {
  git(['fetch', '--quiet', 'origin', BRANCH])
  const commit = git(['rev-parse', 'FETCH_HEAD'])
  const read = (file: string) => git(['show', `${commit}:${file}`])
  return { commit, data: parseData(read(LEDGER_FILE), read(OVERRIDES_FILE)) }
}

/** 目録だけを替えたツリー。手元の index は使わない。 */
const writeTree = (parent: string, ledger: string) => {
  const folder = mkdtempSync(join(tmpdir(), 'production-'))
  const index = join(folder, 'index')
  try {
    const blob = git(['hash-object', '-w', '--stdin'], { input: ledger })
    git(['read-tree', parent], { index })
    git(['update-index', '--cacheinfo', `100644,${blob},${LEDGER_FILE}`], {
      index,
    })
    return git(['write-tree'], { index })
  } finally {
    rmSync(folder, { recursive: true })
  }
}

/** 読んだコミットの上に目録を書いて push する。間に production が変わっていれば例外。 */
export const pushLedger = (
  parent: string,
  ledger: Ledger,
  message: string,
): void => {
  const text = formatLedger(ledger)
  // 次に読めない形のまま公開しない
  parseLedger(text)
  const tree = writeTree(parent, text)
  const commit = git(['commit-tree', tree, '-p', parent, '-F', '-'], {
    input: message,
  })
  try {
    git(['push', '--quiet', 'origin', `${commit}:refs/heads/${BRANCH}`])
  } catch (error) {
    throw new Error(
      `${BRANCH} へ push できませんでした。取り込みの間に ${BRANCH} が変わったのなら（自分が GitHub で書いたときも）、もう一度動かすと進みます\n${String(error)}`,
    )
  }
}
