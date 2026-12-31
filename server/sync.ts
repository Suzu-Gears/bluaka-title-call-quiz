import { PASSPHRASE_LENGTH, readPassphrase } from '../src/core/passphrase'

/**
 * 同期 API（Cloudflare Pages Functions + D1）。
 *
 * サーバーは「同期コード → 記録の文書」の入れ物で、文書の中身は見ない。合わせるのは
 * 端末の仕事。保存の衝突は版番号（rev）で見つけ、409 で今の文書を返す。
 *
 *   POST /api/sync/open    同期コードの保存先を作る。もうあれば、そのまま使う
 *   POST /api/sync/pull    文書を取る
 *   POST /api/sync/push    文書を保存する { rev, doc }。衝突なら 409
 *   POST /api/sync/rotate  同期コードを替える { next }。古い同期コードは使えなくなる
 *   POST /api/sync/delete  文書を消す。その同期コードは使えなくなる
 *   POST /api/sync/saved   何もしない（端末の「パスワードに保存」が使う）
 *
 * - 同期コードは Authorization ヘッダーで受け取り、D1 には SHA-256 だけを置く
 * - 同期コードは端末が作る。サーバーが作ると、返事が届かなかったときに、作り直した
 *   後の同期コードを誰も知らないことになる。open・rotate・delete は、同じものが
 *   もう一度届いても同じ結果になる
 * - 使い終えた同期コードの行は、消さずに閉じる。消すと、知らずに使い続けた端末が
 *   空の保存先を作り直し、記録が 2 つに分かれる
 */

/** D1 のうち、使うものだけ。 */
export interface Statement {
  bind: (...values: unknown[]) => Statement
  first: <T>() => Promise<T | null>
  run: () => Promise<{ meta: { changes: number } }>
}

export interface Database {
  prepare: (sql: string) => Statement
  /** 全部が通るか、全部が無かったことになる。 */
  batch: (statements: Statement[]) => Promise<{ meta: { changes: number } }[]>
}

interface Row {
  rev: number
  doc: string
  closed_at: number | null
  /** 替えた後の同期コードのハッシュ。閉じた行でこれが無ければ、消された行。 */
  moved_to: string | null
}

const MAX_DOC_LENGTH = 1_000_000

interface Limit {
  count: number
  windowMs: number
}
/** 1 つの IP から新しく作れる保存先の数。 */
const OPEN_LIMIT: Limit = { count: 10, windowMs: 60 * 60 * 1000 }
/** 1 つの IP から間違えてよい回数。 */
const MISS_LIMIT: Limit = { count: 20, windowMs: 10 * 60 * 1000 }

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sync_docs (
    key_hash   TEXT PRIMARY KEY,
    rev        INTEGER NOT NULL,
    doc        TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    closed_at  INTEGER,
    moved_to   TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sync_rate (
    bucket   TEXT PRIMARY KEY,
    count    INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  )`,
]

/** 表を作り終えたデータベース。 */
const prepared = new WeakSet<Database>()

const ensureSchema = async (db: Database) => {
  if (!prepared.has(db)) {
    await db.batch(SCHEMA.map((sql) => db.prepare(sql)))
    prepared.add(db)
  }
}

const json = (body: object, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })

const fail = (status: number, error: string): Response =>
  json({ error }, status)

const hashOf = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`bluaka-title-call-quiz:${text}`),
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

/* ---- 回数の制限 ---- */

/** IP アドレスそのものは残さない。 */
const bucketOf = async (request: Request, kind: string) =>
  `${kind}:${await hashOf(request.headers.get('CF-Connecting-IP') ?? '')}`

/** 1 回数えて、上限までなら true。 */
const count = async (
  db: Database,
  bucket: string,
  { count, windowMs }: Limit,
  now: number,
): Promise<boolean> => {
  const row = await db
    .prepare(
      `INSERT INTO sync_rate (bucket, count, reset_at) VALUES (?1, 1, ?2)
       ON CONFLICT(bucket) DO UPDATE SET
         count    = CASE WHEN reset_at < ?3 THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END
       RETURNING count`,
    )
    .bind(bucket, now + windowMs, now)
    .first<{ count: number }>()
  return (row?.count ?? 0) <= count
}

const isOver = async (
  db: Database,
  bucket: string,
  { count }: Limit,
  now: number,
): Promise<boolean> => {
  const row = await db
    .prepare('SELECT count FROM sync_rate WHERE bucket = ?1 AND reset_at >= ?2')
    .bind(bucket, now)
    .first<{ count: number }>()
  return (row?.count ?? 0) >= count
}

/* ---- 文書 ---- */

const find = (db: Database, hash: string) =>
  db
    .prepare(
      'SELECT rev, doc, closed_at, moved_to FROM sync_docs WHERE key_hash = ?1',
    )
    .bind(hash)
    .first<Row>()

/** 使える行なら文書を、閉じた行ならその理由を返す。 */
const show = ({ rev, doc, closed_at, moved_to }: Row, status = 200) =>
  closed_at === null
    ? json({ rev, doc }, status)
    : fail(410, moved_to ? 'moved' : 'deleted')

const open = async (
  db: Database,
  request: Request,
  hash: string,
  now: number,
): Promise<Response> => {
  const row = await find(db, hash)
  if (row) {
    return show(row)
  }
  if (!(await count(db, await bucketOf(request, 'open'), OPEN_LIMIT, now))) {
    return fail(429, 'too many')
  }
  await db.batch([
    db
      .prepare(
        `INSERT INTO sync_docs (key_hash, rev, doc, created_at, updated_at)
         VALUES (?1, 0, '', ?2, ?2) ON CONFLICT(key_hash) DO NOTHING`,
      )
      .bind(hash, now),
    // ついでに、期限の過ぎた回数を片付ける
    db.prepare('DELETE FROM sync_rate WHERE reset_at < ?1').bind(now),
  ])
  const made = await find(db, hash)
  return made ? show(made) : fail(500, 'not saved')
}

const push = async (
  db: Database,
  hash: string,
  { rev, doc }: Record<string, unknown>,
  now: number,
): Promise<Response> => {
  if (typeof rev !== 'number' || typeof doc !== 'string' || doc === '') {
    return fail(400, 'rev and doc required')
  }
  if (doc.length > MAX_DOC_LENGTH) {
    return fail(413, 'too large')
  }
  const { meta } = await db
    .prepare(
      `UPDATE sync_docs SET doc = ?1, rev = rev + 1, updated_at = ?2
       WHERE key_hash = ?3 AND rev = ?4 AND closed_at IS NULL`,
    )
    .bind(doc, now, hash, rev)
    .run()
  if (meta.changes === 1) {
    return json({ rev: rev + 1 })
  }
  const row = await find(db, hash)
  return row ? show(row, 409) : fail(401, 'unknown')
}

const rotate = async (
  db: Database,
  hash: string,
  { next }: Record<string, unknown>,
  now: number,
): Promise<Response> => {
  const passphrase = typeof next === 'string' ? readPassphrase(next) : null
  if (passphrase?.length !== PASSPHRASE_LENGTH) {
    return fail(400, 'next required')
  }
  const nextHash = await hashOf(passphrase)
  // 閉じるのと移すのを、続けて行う。もう閉じた行や、使われている同期コードでは、
  // どちらも起きない
  await db.batch([
    db
      .prepare(
        `UPDATE sync_docs SET closed_at = ?1, moved_to = ?2
         WHERE key_hash = ?3 AND closed_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM sync_docs WHERE key_hash = ?2)`,
      )
      .bind(now, nextHash, hash),
    db
      .prepare(
        `INSERT INTO sync_docs (key_hash, rev, doc, created_at, updated_at)
         SELECT moved_to, rev, doc, created_at, ?1 FROM sync_docs
         WHERE key_hash = ?2 AND moved_to = ?3
         ON CONFLICT(key_hash) DO NOTHING`,
      )
      .bind(now, hash, nextHash),
    db
      .prepare(
        `UPDATE sync_docs SET doc = ''
         WHERE key_hash = ?1 AND closed_at IS NOT NULL`,
      )
      .bind(hash),
  ])
  const row = await find(db, hash)
  if (row?.moved_to === nextHash) {
    return json({})
  }
  return row && row.closed_at !== null ? show(row) : fail(409, 'taken')
}

const remove = async (db: Database, hash: string, now: number) => {
  await db
    .prepare(
      `UPDATE sync_docs SET doc = '', closed_at = ?1
       WHERE key_hash = ?2 AND closed_at IS NULL`,
    )
    .bind(now, hash)
    .run()
  return json({})
}

/* ---- 受け付ける ---- */

const readBody = async (request: Request): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await request.json()
    return typeof body === 'object' && body !== null ? { ...body } : {}
  } catch {
    return {}
  }
}

const ACTIONS = ['open', 'pull', 'push', 'rotate', 'delete']

export const handleSync = async (
  request: Request,
  action: string,
  db: Database | undefined,
  now = Date.now(),
): Promise<Response> => {
  if (action !== 'saved' && !ACTIONS.includes(action)) {
    return fail(404, 'not found')
  }
  if (request.method !== 'POST') {
    return fail(405, 'POST only')
  }
  if (action === 'saved') {
    return new Response(null, { status: 204 })
  }
  if (!db) {
    return fail(503, 'no database')
  }
  await ensureSchema(db)

  const missBucket = await bucketOf(request, 'miss')
  if (await isOver(db, missBucket, MISS_LIMIT, now)) {
    return fail(429, 'too many')
  }
  const header = request.headers.get('Authorization') ?? ''
  const passphrase = readPassphrase(header.replace(/^Bearer\s+/i, ''))
  const hash = passphrase && (await hashOf(passphrase))
  if (hash && action === 'open') {
    return open(db, request, hash, now)
  }
  const row = hash && (await find(db, hash))
  if (!hash || !row) {
    await count(db, missBucket, MISS_LIMIT, now)
    return fail(401, 'unknown')
  }
  switch (action) {
    case 'push':
      return push(db, hash, await readBody(request), now)
    case 'rotate':
      return rotate(db, hash, await readBody(request), now)
    case 'delete':
      return remove(db, hash, now)
    default:
      return show(row)
  }
}
