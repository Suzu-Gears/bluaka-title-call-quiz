/**
 * 作り直す前（2.1）の画面が使っていた処理の写し。記録と挑戦状が、前と同じ意味で
 * 読めることを確かめるために残す。直さない。
 */

export interface ProficiencyEntry {
  correct: number
  attempts: number
  /** 現在の連続正解数。誤答で 0 に戻る。復習対象からの卒業判定に使う。 */
  streak: number
}

export type ProficiencyMap = Record<string, ProficiencyEntry>

function normalizeProficiencyMap(raw: unknown): ProficiencyMap {
  if (!raw || typeof raw !== 'object') {
    return {}
  }

  const result: ProficiencyMap = {}
  for (const [name, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object') {
      continue
    }
    const maybeCorrect = Number((value as { correct?: unknown }).correct)
    const maybeAttempts = Number((value as { attempts?: unknown }).attempts)
    if (!Number.isFinite(maybeCorrect) || !Number.isFinite(maybeAttempts)) {
      continue
    }
    const maybeStreak = Number((value as { streak?: unknown }).streak)
    result[name] = {
      correct: Math.max(0, Math.floor(maybeCorrect)),
      attempts: Math.max(0, Math.floor(maybeAttempts)),
      streak: Number.isFinite(maybeStreak)
        ? Math.max(0, Math.floor(maybeStreak))
        : 0,
    }
  }
  return result
}

export function mergeProficiency(
  a: ProficiencyMap,
  b: ProficiencyMap,
): ProficiencyMap {
  const merged: ProficiencyMap = { ...a }
  for (const [name, theirs] of Object.entries(b)) {
    const ours = Object.hasOwn(merged, name) ? merged[name] : undefined
    if (!ours) {
      merged[name] = theirs
      continue
    }
    const ourWrong = Math.max(0, ours.attempts - ours.correct)
    const theirWrong = Math.max(0, theirs.attempts - theirs.correct)
    const correct = Math.max(ours.correct, theirs.correct)
    merged[name] = {
      correct,
      attempts: correct + Math.max(ourWrong, theirWrong),
      streak:
        ourWrong === theirWrong
          ? Math.max(ours.streak, theirs.streak)
          : ourWrong > theirWrong
            ? ours.streak
            : theirs.streak,
    }
  }
  return merged
}

export function applyAnswerToEntry(
  entry: ProficiencyEntry | undefined,
  isCorrect: boolean,
): ProficiencyEntry {
  const base = entry ?? { correct: 0, attempts: 0, streak: 0 }
  return {
    correct: base.correct + (isCorrect ? 1 : 0),
    attempts: base.attempts + 1,
    streak: isCorrect ? base.streak + 1 : 0,
  }
}

export function isClearedEntry(entry?: ProficiencyEntry): boolean {
  return (entry?.correct ?? 0) > 0
}

export function needsReviewEntry(entry?: ProficiencyEntry): boolean {
  if (!entry) {
    return false
  }
  return entry.attempts > entry.correct && entry.streak < 2
}

function normalizeKanaForSearch(value: string): string {
  return value.replace(/[ぁ-ゖ]/g, (char) =>
    // Hiragana(U+3041-U+3096) and Katakana(U+30A1-U+30F6) are offset by 0x60.
    String.fromCharCode(char.charCodeAt(0) + 0x60),
  )
}

export function normalizeQuizAnswer(value: string): string {
  // ひらがな入力でも正解にする(サジェスト検索がかな無視のため、判定も揃える)。
  return normalizeKanaForSearch(
    String(value ?? '')
      .normalize('NFKC')
      .replace(/\s+/g, '')
      .toLowerCase(),
  )
}

export function buildProgressExport(
  proficiency: ProficiencyMap,
  exportedAt: string,
): unknown {
  return {
    formatVersion: 1,
    exportedAt,
    proficiency: normalizeProficiencyMap(proficiency),
  }
}

const SHARED_QUIZ_VERSION_V2 = 2

const SHARED_QUIZ_TITLE_MAX_LENGTH = 40

const SHARED_QUIZ_AUTHOR_MAX_LENGTH = 20

const SHARED_QUIZ_DESC_MAX_LENGTH = 100

const SHARED_QUIZ_MAX_QUESTIONS = 100

const SHARED_QUIZ_CHOICE_MAX_WRONG = 7

const SHARED_QUIZ_MATCH_MIN_ENTRIES = 2

const SHARED_QUIZ_MATCH_MAX_ENTRIES = 6

const SHARED_QUIZ_ENCODED_MAX_LENGTH = 20000

interface SharedQuizChoiceQuestion {
  t: 'c'
  a: number
  o: number[]
  r?: number
  clip?: string
}

interface SharedQuizMatchQuestion {
  t: 'm'
  e: number[]
}

interface SharedQuizInputQuestion {
  t: 'i'
  a: number
  lu?: boolean
  clip?: string
}

type SharedQuizQuestion =
  | SharedQuizChoiceQuestion
  | SharedQuizMatchQuestion
  | SharedQuizInputQuestion

interface SharedQuizPayloadV2 {
  v: 2
  title: string
  author?: string
  desc?: string
  /** true なら挑むたびに出題順をシャッフルする。既定は作成順。 */
  shuffle?: boolean
  q: SharedQuizQuestion[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const normalizeStudentId = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : null

const normalizeText = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''

const CLIP_REF_PATTERN = /^[A-Za-z0-9_-]+\.g[1-9]\d*$/

const normalizeClipRef = (value: unknown): string | undefined =>
  typeof value === 'string' && CLIP_REF_PATTERN.test(value) ? value : undefined

function normalizeSharedQuizQuestion(raw: unknown): SharedQuizQuestion | null {
  if (!isRecord(raw)) {
    return null
  }
  if (raw.t === 'c') {
    const a = normalizeStudentId(raw.a)
    if (a === null || !Array.isArray(raw.o)) {
      return null
    }
    const o = [
      ...new Set(
        raw.o
          .map(normalizeStudentId)
          .filter((id): id is number => id !== null && id !== a),
      ),
    ].slice(0, SHARED_QUIZ_CHOICE_MAX_WRONG)
    const r = Math.min(
      typeof raw.r === 'number' && Number.isInteger(raw.r) && raw.r > 0
        ? raw.r
        : 0,
      SHARED_QUIZ_CHOICE_MAX_WRONG - o.length,
    )
    if (o.length + r === 0) {
      return null
    }
    const clip = normalizeClipRef(raw.clip)
    return { t: 'c', a, o, ...(r > 0 ? { r } : {}), ...(clip ? { clip } : {}) }
  }
  if (raw.t === 'm') {
    if (!Array.isArray(raw.e)) {
      return null
    }
    const e = [
      ...new Set(
        raw.e.map(normalizeStudentId).filter((id): id is number => id !== null),
      ),
    ]
    if (
      e.length < SHARED_QUIZ_MATCH_MIN_ENTRIES ||
      e.length > SHARED_QUIZ_MATCH_MAX_ENTRIES
    ) {
      return null
    }
    return { t: 'm', e }
  }
  if (raw.t === 'i') {
    const a = normalizeStudentId(raw.a)
    if (a === null) {
      return null
    }
    const clip = normalizeClipRef(raw.clip)
    return {
      t: 'i',
      a,
      ...(raw.lu === true ? { lu: true } : {}),
      ...(clip ? { clip } : {}),
    }
  }
  return null
}

function normalizeSharedQuizPayloadV2(
  raw: unknown,
): SharedQuizPayloadV2 | null {
  if (!isRecord(raw) || !Array.isArray(raw.q)) {
    return null
  }
  const q = raw.q
    .map(normalizeSharedQuizQuestion)
    .filter((question): question is SharedQuizQuestion => question !== null)
    .slice(0, SHARED_QUIZ_MAX_QUESTIONS)
  if (q.length === 0) {
    return null
  }
  const author = normalizeText(raw.author, SHARED_QUIZ_AUTHOR_MAX_LENGTH)
  const desc = normalizeText(raw.desc, SHARED_QUIZ_DESC_MAX_LENGTH)
  return {
    v: SHARED_QUIZ_VERSION_V2,
    title: normalizeText(raw.title, SHARED_QUIZ_TITLE_MAX_LENGTH),
    ...(author ? { author } : {}),
    ...(desc ? { desc } : {}),
    ...(raw.shuffle === true ? { shuffle: true } : {}),
    q,
  }
}

const base64UrlToBytes = (text: string): Uint8Array => {
  const base64 = text.replaceAll('-', '+').replaceAll('_', '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

const pipeBytes = async (
  bytes: Uint8Array,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array> => {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(transform)
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function decodeSharedQuizPayload(
  encoded: string,
): Promise<SharedQuizPayloadV2 | null> {
  if (encoded.length > SHARED_QUIZ_ENCODED_MAX_LENGTH) {
    return null
  }
  try {
    let jsonBytes: Uint8Array
    if (encoded.startsWith('1.')) {
      jsonBytes = await pipeBytes(
        base64UrlToBytes(encoded.slice('1.'.length)),
        new DecompressionStream('deflate-raw'),
      )
    } else if (encoded.startsWith('0.')) {
      jsonBytes = base64UrlToBytes(encoded.slice('0.'.length))
    } else {
      return null
    }
    const raw: unknown = JSON.parse(new TextDecoder().decode(jsonBytes))
    return normalizeSharedQuizPayloadV2(raw)
  } catch {
    return null
  }
}
