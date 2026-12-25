import { DatabaseSync } from 'node:sqlite'

import type { Database, Statement } from '../../server/sync'

/** 手元の SQLite を、D1 と同じ形で使う。path を省くと、メモリの中だけに置く。 */
export const openLocalD1 = (path = ':memory:'): Database => {
  const sqlite = new DatabaseSync(path)
  const statement = (sql: string, values: unknown[]): Statement => {
    // node:sqlite は、番号の付いた ? を名前として扱う
    const named = Object.fromEntries(
      values.map((value, i) => [`?${i + 1}`, value as string | number | null]),
    )
    return {
      bind: (...next) => statement(sql, next),
      first: async <T>() =>
        (sqlite.prepare(sql).get(named) as T | undefined) ?? null,
      run: async () => ({
        meta: { changes: Number(sqlite.prepare(sql).run(named).changes) },
      }),
    }
  }
  return {
    prepare: (sql) => statement(sql, []),
    batch: async (statements) => {
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        const results = []
        for (const { run } of statements) {
          results.push(await run())
        }
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
}
