import type { Student } from '@/lib/interfaces'

const DEFAULT_QUESTION_COUNT = 10

export interface QuizFilterOptions {
  includeNormal: boolean
  includeCostume: boolean
  includeCollaboration: boolean
}

export interface QuizCandidate {
  name: Student['Name']
  costume: Student['Costume']
  isCollaboration: boolean
}

export interface ProficiencyEntry {
  correct: number
  attempts: number
  /** 現在の連続正解数。誤答で 0 に戻る。復習対象からの卒業判定に使う。 */
  streak: number
}

/** この回数連続で正解したら復習対象から外れる。 */
export const REVIEW_CLEAR_STREAK = 2

export interface QuizResultSummaryEntry {
  isCorrect: boolean
}

export type ProficiencyMap = Record<string, ProficiencyEntry>

// Trailing ASCII letters can indicate incomplete romaji during IME composition (e.g. "あk").
// Input is normalized to lowercase before this check.
const TRAILING_ROMAJI_PATTERN = /[a-z]$/

export function filterCandidates(
  candidates: readonly QuizCandidate[],
  options: QuizFilterOptions,
): QuizCandidate[] {
  return candidates.filter((candidate) => {
    if (candidate.isCollaboration) {
      return options.includeCollaboration
    }
    if (candidate.costume) {
      return options.includeCostume
    }
    return options.includeNormal
  })
}

export function normalizeProficiencyMap(raw: unknown): ProficiencyMap {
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

export function mergeWithStudents(
  proficiency: ProficiencyMap,
  studentNames: readonly string[],
): ProficiencyMap {
  const next: ProficiencyMap = { ...proficiency }
  for (const name of studentNames) {
    if (!next[name]) {
      next[name] = { correct: 0, attempts: 0, streak: 0 }
    }
  }
  return next
}

/**
 * 2 つの記録を、生徒ごとに「正解数の多い方」と「誤答数の多い方」で合わせる。
 *
 * 合計できないのは、どちらの端末で答えた分かが記録に残っていないため。足すと
 * 同じ回答を二重に数える。多い方なら、何度合わせても、どの順で合わせても
 * 結果が変わらない。
 *
 * 回答数ではなく誤答数で比べるのは、片方で正解、もう片方で誤答した生徒を
 * 復習の対象に残すため(回答数の多い方を取ると、どちらも 1 回なので誤答が消える)。
 * 連続正解数は誤答の多い方のものを使う。誤答が同数なら、その後に正解を
 * 重ねた方が新しいので、大きい方にする。
 */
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

/** 1 回の回答を記録した新しいエントリを返す。誤答は連続正解数をリセットする。 */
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

/** 一度でも正解したことがあるか(攻略済みか)。 */
export function isClearedEntry(entry?: ProficiencyEntry): boolean {
  return (entry?.correct ?? 0) > 0
}

/**
 * 復習が必要か。誤答したことがあり、その後まだ連続 REVIEW_CLEAR_STREAK 回
 * 正解していない生徒が対象。最後に正解していても直近の連続正解が足りなければ残る。
 */
export function needsReviewEntry(entry?: ProficiencyEntry): boolean {
  if (!entry) {
    return false
  }
  return entry.attempts > entry.correct && entry.streak < REVIEW_CLEAR_STREAK
}

/** 学習モードの出題対象(まだ一度も正解していない生徒)。 */
export function selectLearningTargets(
  names: readonly string[],
  proficiency: ProficiencyMap,
): string[] {
  return names.filter((name) => !isClearedEntry(proficiency[name]))
}

/** 復習モードの出題対象。 */
export function selectReviewTargets(
  names: readonly string[],
  proficiency: ProficiencyMap,
): string[] {
  return names.filter((name) => needsReviewEntry(proficiency[name]))
}

export function calculateAccuracy(entry?: ProficiencyEntry): number {
  if (!entry || entry.attempts <= 0) {
    return 0
  }
  return Math.round((entry.correct / entry.attempts) * 1000) / 10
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

export function normalizeKanaForSearch(value: string): string {
  return value.replace(/[ぁ-ゖ]/g, (char) =>
    // Hiragana(U+3041-U+3096) and Katakana(U+30A1-U+30F6) are offset by 0x60.
    String.fromCharCode(char.charCodeAt(0) + 0x60),
  )
}

export function normalizeNameInputForSearch(rawInput: string): string {
  const normalizedInput = normalizeQuizAnswer(rawInput.trim())
  if (!normalizedInput) {
    return ''
  }
  const shouldTrimLast =
    isTransientNameInputQuery(rawInput) &&
    TRAILING_ROMAJI_PATTERN.test(normalizedInput)
  const trimmedInput = shouldTrimLast
    ? normalizedInput.slice(0, -1)
    : normalizedInput
  if (!trimmedInput) {
    return ''
  }
  return normalizeKanaForSearch(trimmedInput)
}

export function buildNameInputSuggestions(
  allNames: readonly string[],
  activeNames: readonly string[],
  rawInput: string,
  maxCount = 8,
): string[] {
  const normalizedKanaInput = normalizeNameInputForSearch(rawInput)
  if (!normalizedKanaInput) {
    return []
  }
  const activeSet = new Set(activeNames)
  return [...allNames]
    .filter((name) => activeSet.has(name))
    .map((name) => ({
      name,
      searchKey: normalizeKanaForSearch(normalizeQuizAnswer(name)),
    }))
    .filter(({ searchKey }) => searchKey.includes(normalizedKanaInput))
    .sort((a, b) => {
      const aStartsWith = a.searchKey.startsWith(normalizedKanaInput)
      const bStartsWith = b.searchKey.startsWith(normalizedKanaInput)
      if (aStartsWith !== bStartsWith) {
        return aStartsWith ? -1 : 1
      }
      return a.name.localeCompare(b.name, 'ja')
    })
    .map(({ name }) => name)
    .slice(0, Math.max(0, maxCount))
}

export function isTransientNameInputQuery(rawInput: string): boolean {
  const normalizedInput = normalizeQuizAnswer(rawInput.trim())
  if (!normalizedInput) {
    return false
  }
  const hasKana = /[ぁ-ゖァ-ヺ]/.test(normalizedInput)
  const hasAsciiLetter = /[a-z]/.test(normalizedInput)
  return hasKana && hasAsciiLetter
}

export function resolveStudentCategory(
  costume?: string,
  isCollaboration?: boolean,
): 'normal' | 'costume' | 'collaboration' {
  if (isCollaboration) {
    return 'collaboration'
  }
  if (costume) {
    return 'costume'
  }
  return 'normal'
}

export function resolveQuestionCount(
  rawValue: number,
  maxQuestions: number,
  fallback = DEFAULT_QUESTION_COUNT,
): number {
  if (maxQuestions <= 0) {
    return 0
  }
  const parsed = Math.floor(Number(rawValue))
  if (!Number.isFinite(parsed) || parsed < 1) {
    return Math.max(1, Math.min(fallback, maxQuestions))
  }
  return Math.max(1, Math.min(parsed, maxQuestions))
}

export function resolveMultipleChoiceMaxQuestions(
  candidateCount: number,
  choiceCount = 4,
): number {
  if (choiceCount < 2 || candidateCount < choiceCount) {
    return 0
  }
  return Math.floor(candidateCount / choiceCount)
}

export function summarizeQuizResults(
  results: readonly QuizResultSummaryEntry[],
) {
  const totalCount = results.length
  const correctCount = results.filter((entry) => entry.isCorrect).length
  const wrongCount = Math.max(0, totalCount - correctCount)
  const accuracy =
    totalCount > 0 ? Math.round((correctCount / totalCount) * 1000) / 10 : 0
  return {
    totalCount,
    correctCount,
    wrongCount,
    accuracy,
    isPerfect: totalCount > 0 && correctCount === totalCount,
  }
}
