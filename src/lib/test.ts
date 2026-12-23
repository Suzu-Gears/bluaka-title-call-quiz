import assert from 'node:assert/strict'

import { characterOf } from '@/core/studentName'
import { formatBytes, normalizeCacheManifest } from '@/lib/assetCache'
import { formatClipRef, formatImageKey } from '@/lib/assetKeys'
import { buildChallengePlans } from '@/lib/challengePlan'
import type { QuizEntry, TitleCallClip } from '@/lib/interfaces'
import { syncProgress } from '@/lib/progressSync'
import {
  buildProgressExport,
  countProficiencyRecords,
  parseProgressExport,
  serializeProgressExport,
} from '@/lib/progressTransfer'
import { buildChoices, shuffleArray } from '@/lib/quizEngine'
import {
  applyAnswerToEntry,
  buildNameInputSuggestions,
  calculateAccuracy,
  filterCandidates,
  isClearedEntry,
  isTransientNameInputQuery,
  mergeProficiency,
  mergeWithStudents,
  needsReviewEntry,
  normalizeKanaForSearch,
  normalizeNameInputForSearch,
  normalizeProficiencyMap,
  normalizeQuizAnswer,
  resolveMultipleChoiceMaxQuestions,
  resolveQuestionCount,
  resolveStudentCategory,
  selectLearningTargets,
  selectReviewTargets,
  summarizeQuizResults,
  type ProficiencyMap,
} from '@/lib/quizProgress'
import {
  buildQuestionSheetText,
  buildResultShareText,
  buildSharedQuizUrl,
  buildTweetIntentUrl,
  decodeSharedQuizPayload,
  encodeSharedQuizPayload,
  extractSharedQuizParam,
  matchPastedStudentNames,
  normalizeSharedQuizPayload,
  parseQuestionSheetText,
  summarizeQuestionTypes,
  type SharedQuizPayloadV2,
} from '@/lib/quizShare'
import {
  fetchRemoteProgress,
  isValidSyncCode,
  isValidSyncEndpointUrl,
  parseSyncPayload,
  pushRemoteProgress,
  readSyncResponse,
} from '@/lib/syncClient'
import {
  clipsForMember,
  orderClipsForBrowsing,
  pickRandomClip,
  selectPlayableClips,
  sortTitleCallClips,
} from '@/lib/titleCallClips'
import {
  formatAnswerResultStatus,
  formatClipBadge,
  formatQuizFinishedStatus,
  formatQuizQuestionStatus,
  formatResultEntryCorrectAnswer,
  formatResultEntryStatus,
  formatResultEntryUserAnswer,
  formatResultSummary,
  QUIZ_UI_TEXT,
  SORT_DIRECTION_LABEL,
} from '@/lib/uiText'
const deterministicRandom = () => 0

{
  const shuffled = shuffleArray([1, 2, 3, 4], deterministicRandom)
  assert.deepEqual(shuffled, [2, 3, 4, 1])
}

{
  const choices = buildChoices(
    'correct',
    ['correct', 'choice1', 'choice2', 'choice3', 'choice4'],
    4,
    deterministicRandom,
  )
  assert.equal(choices.length, 4)
  assert.ok(choices.includes('correct'))
  assert.equal(new Set(choices).size, 4)
}

{
  assert.throws(
    () => buildChoices('correct', ['correct', 'choice1'], 4),
    /Not enough candidates/,
  )
}

{
  const candidates = [
    { name: 'A', costume: '', isCollaboration: false },
    { name: 'A(衣装)', costume: '衣装', isCollaboration: false },
    { name: 'B', costume: '', isCollaboration: true },
  ]
  assert.deepEqual(
    filterCandidates(candidates, {
      includeNormal: true,
      includeCostume: false,
      includeCollaboration: false,
    }).map(({ name }) => name),
    ['A'],
  )
  assert.deepEqual(
    filterCandidates(candidates, {
      includeNormal: false,
      includeCostume: true,
      includeCollaboration: true,
    }).map(({ name }) => name),
    ['A(衣装)', 'B'],
  )
}

{
  const normalized = normalizeProficiencyMap({
    A: { correct: 2, attempts: 3, streak: 1 },
    B: { correct: -1, attempts: 1 },
    C: { correct: 'x', attempts: 1 },
  })
  assert.deepEqual(normalized, {
    A: { correct: 2, attempts: 3, streak: 1 },
    B: { correct: 0, attempts: 1, streak: 0 },
  })
}

{
  const merged = mergeWithStudents(
    { A: { correct: 2, attempts: 3, streak: 1 } },
    ['A', 'B', 'C'],
  )
  assert.deepEqual(merged.B, { correct: 0, attempts: 0, streak: 0 })
  assert.deepEqual(merged.C, { correct: 0, attempts: 0, streak: 0 })
}

{
  assert.equal(calculateAccuracy({ correct: 3, attempts: 4, streak: 1 }), 75)
  assert.equal(calculateAccuracy({ correct: 0, attempts: 0, streak: 0 }), 0)
}

// --- 回答の記録と学習・復習プールの選別 ---
{
  // 未回答 → 誤答 → 正解 → 正解 の流れ
  let entry = applyAnswerToEntry(undefined, false)
  assert.deepEqual(entry, { correct: 0, attempts: 1, streak: 0 })
  entry = applyAnswerToEntry(entry, true)
  assert.deepEqual(entry, { correct: 1, attempts: 2, streak: 1 })
  entry = applyAnswerToEntry(entry, true)
  assert.deepEqual(entry, { correct: 2, attempts: 3, streak: 2 })

  const map = {
    未出題: { correct: 0, attempts: 0, streak: 0 },
    未正解: { correct: 0, attempts: 2, streak: 0 },
    直近誤答: { correct: 3, attempts: 5, streak: 0 },
    復帰途中: { correct: 4, attempts: 5, streak: 1 },
    卒業済み: { correct: 5, attempts: 6, streak: 2 },
    誤答なし: { correct: 1, attempts: 1, streak: 1 },
  }
  const names = Object.keys(map)
  // 学習対象 = まだ一度も正解していない生徒(未出題も含む)
  assert.deepEqual(selectLearningTargets(names, map), ['未出題', '未正解'])
  // 復習対象 = 誤答歴があり、まだ連続2回正解していない生徒。
  // 最後に正解していても連続正解が足りなければ残る(復帰途中)。
  assert.deepEqual(selectReviewTargets(names, map), [
    '未正解',
    '直近誤答',
    '復帰途中',
  ])
  assert.equal(needsReviewEntry(map.卒業済み), false)
  assert.equal(needsReviewEntry(map.誤答なし), false)
  assert.equal(needsReviewEntry(undefined), false)
  assert.equal(isClearedEntry(map.未正解), false)
  assert.equal(isClearedEntry(map.誤答なし), true)
}

{
  assert.equal(normalizeQuizAnswer('  ｱｲﾘ  '), 'アイリ')
  assert.equal(normalizeQuizAnswer('Ａ b　c'), 'abc')
  // ひらがな入力もカタカナの正式名と同一視する
  assert.equal(normalizeQuizAnswer('はなこ'), normalizeQuizAnswer('ハナコ'))
  assert.equal(
    normalizeQuizAnswer('ほしの(臨戦)'),
    normalizeQuizAnswer('ホシノ（臨戦）'),
  )
}

{
  const suggestions = buildNameInputSuggestions(
    ['アリス', 'イオリ', 'アル', 'アスナ'],
    ['アリス', 'アル', 'アスナ'],
    'ア',
    3,
  )
  assert.deepEqual(suggestions, ['アスナ', 'アリス', 'アル'])
  assert.deepEqual(buildNameInputSuggestions(['アリス'], ['アリス'], '   '), [])
  assert.deepEqual(
    buildNameInputSuggestions(
      ['アリス', 'アスナ'],
      ['アリス', 'アスナ'],
      'あす',
    ),
    ['アスナ'],
  )
  assert.deepEqual(
    buildNameInputSuggestions(['キサキ', 'サキ'], ['キサキ', 'サキ'], 'サキ'),
    ['サキ', 'キサキ'],
  )
  assert.equal(normalizeKanaForSearch(normalizeQuizAnswer('さき')), 'サキ')
  assert.equal(isTransientNameInputQuery('あｒ'), true)
  assert.equal(isTransientNameInputQuery('アル'), false)
  assert.equal(isTransientNameInputQuery('ar'), false)
  assert.equal(isTransientNameInputQuery('  あＲ  '), true)
  assert.equal(normalizeNameInputForSearch('あｋ'), 'ア')
  assert.deepEqual(buildNameInputSuggestions(['ア'], ['ア'], 'あｋ'), ['ア'])
}

{
  assert.equal(resolveStudentCategory('', false), 'normal')
  assert.equal(resolveStudentCategory('イベント衣装', false), 'costume')
  assert.equal(resolveStudentCategory('', true), 'collaboration')
}

{
  assert.equal(resolveQuestionCount(1, 30), 1)
  assert.equal(resolveQuestionCount(20, 10), 10)
  assert.equal(resolveQuestionCount(0, 5), 5)
  assert.equal(resolveQuestionCount(Number.NaN, 8), 8)
}

{
  assert.equal(resolveMultipleChoiceMaxQuestions(120), 30)
  assert.equal(resolveMultipleChoiceMaxQuestions(4), 1)
  assert.equal(resolveMultipleChoiceMaxQuestions(3), 0)
  assert.equal(resolveMultipleChoiceMaxQuestions(0), 0)
  assert.equal(resolveMultipleChoiceMaxQuestions(10, 5), 2)
  assert.equal(resolveMultipleChoiceMaxQuestions(11, 4), 2)
}

{
  const summary = summarizeQuizResults([
    { isCorrect: true },
    { isCorrect: false },
    { isCorrect: true },
  ])
  assert.deepEqual(summary, {
    totalCount: 3,
    correctCount: 2,
    wrongCount: 1,
    accuracy: 66.7,
    isPerfect: false,
  })
}

{
  const perfect = summarizeQuizResults([
    { isCorrect: true },
    { isCorrect: true },
  ])
  assert.equal(perfect.isPerfect, true)
  assert.equal(perfect.accuracy, 100)
}

{
  assert.equal(SORT_DIRECTION_LABEL.asc, '昇順')
  assert.equal(SORT_DIRECTION_LABEL.desc, '降順')
  assert.equal(QUIZ_UI_TEXT.next, '次へ')
  assert.equal(QUIZ_UI_TEXT.start, '開始')
  assert.equal(formatQuizQuestionStatus(3), '第3問: このタイトルコールは誰？')
  assert.equal(formatQuizFinishedStatus(8, 10), '終了！8 / 10 問正解')
  assert.equal(formatAnswerResultStatus(true, 'アリス'), '正解！')
  assert.equal(
    formatAnswerResultStatus(false, 'アリス'),
    '不正解… 正解は「アリス」',
  )
  assert.equal(
    formatResultSummary(7, 10, 3, 70),
    '正解: 7 / 10 ・不正解: 3 ・正答率: 70%',
  )
  assert.equal(formatResultEntryStatus(2, true), '第2問 正解')
  assert.equal(formatResultEntryStatus(2, false), '第2問 不正解')
  assert.equal(formatResultEntryCorrectAnswer('ヒナ'), '正答: ヒナ')
  assert.equal(formatResultEntryUserAnswer('ホシノ'), '回答: ホシノ')
  assert.equal(formatResultEntryUserAnswer(''), '回答: （未回答）')
  assert.equal(formatClipBadge(0, 1, undefined), '')
  assert.equal(formatClipBadge(0, 2, undefined), '1/2')
  assert.equal(formatClipBadge(1, 2, '旧声優版'), '2/2 旧声優版')
  assert.equal(formatClipBadge(0, 1, '旧声優版'), '旧声優版')
}

// --- アセットの場所と、クリップの名前 ---
{
  assert.equal(formatImageKey(10143), 'image/10143.webp')
  // フォルダ(生徒Id)を含めない。挑戦状の URL に残っても壊れないようにする。
  assert.equal(formatClipRef('ch0355_title', 3), 'ch0355_title.g3')
}

// --- クリップの選択と並び ---
{
  const clip = (
    clipId: string,
    generation: number,
    label?: string,
  ): TitleCallClip => ({
    clipId,
    generation,
    file: `audio/1/${clipId}.g${generation}.mp3`,
    ownerId: 1,
    ...(label ? { label } : {}),
  })

  const cherino = [
    clip('cherino_title', 1, '旧声優版'),
    clip('cherino_title', 2),
  ]
  assert.deepEqual(
    selectPlayableClips(cherino, false).map((c) => c.generation),
    [2],
  )
  assert.deepEqual(
    selectPlayableClips(cherino, true).map((c) => c.generation),
    [1, 2],
  )
  // カード一覧は最新世代が先頭
  assert.deepEqual(
    orderClipsForBrowsing(cherino).map((c) => c.generation),
    [2, 1],
  )

  // バリアント(clipId 違い)は既定でも両方残る
  const shun = [clip('ch0355_title', 1), clip('np0288_title', 1)]
  assert.equal(selectPlayableClips(shun, false).length, 2)
  assert.deepEqual(
    sortTitleCallClips([
      clip('b_title', 1),
      clip('a_title', 2),
      clip('a_title', 1),
    ]).map((c) => `${c.clipId}.g${c.generation}`),
    ['a_title.g1', 'a_title.g2', 'b_title.g1'],
  )

  assert.deepEqual(selectPlayableClips([], false), [])
  assert.equal(pickRandomClip([]), null)
  assert.equal(pickRandomClip(shun, () => 0)?.clipId, 'ch0355_title')
  assert.equal(pickRandomClip(shun, () => 0.99)?.clipId, 'np0288_title')

  // メンバー(形態)ごとのカードが再生するクリップ:
  // 自分に帰属するものがあればそれのみ、無ければグループ共有で全クリップ。
  const shunWithOwners = [
    { ...clip('ch0355_title', 1), ownerId: 10143 },
    { ...clip('np0288_title', 1), ownerId: 10144 },
  ]
  assert.deepEqual(
    clipsForMember(shunWithOwners, 10143).map((c) => c.clipId),
    ['ch0355_title'],
  )
  assert.deepEqual(
    clipsForMember(shunWithOwners, 10144).map((c) => c.clipId),
    ['np0288_title'],
  )
  // ホシノ（臨戦）の dealer 形態: 自分のクリップが無い → 共有音声を再生
  const rinsenShared = [{ ...clip('ch0258_title', 1), ownerId: 10098 }]
  assert.deepEqual(
    clipsForMember(rinsenShared, 10099).map((c) => c.clipId),
    ['ch0258_title'],
  )
  assert.deepEqual(clipsForMember([], 10099), [])
}

// --- 同じキャラの別衣装をまとめる名前 ---
{
  assert.equal(characterOf('シュン（水着）'), 'シュン')
}

// --- 進捗のエクスポート / インポート ---
{
  const proficiency = {
    アリス: { correct: 3, attempts: 4, streak: 1 },
    ホシノ: { correct: 0, attempts: 0, streak: 0 },
  }
  const exported = buildProgressExport(proficiency, '2026-08-16T00:00:00.000Z')
  assert.equal(exported.formatVersion, 1)
  const roundTripped = parseProgressExport(serializeProgressExport(exported))
  assert.deepEqual(roundTripped, proficiency)

  // 素の習熟度マップも受け付ける
  assert.deepEqual(
    parseProgressExport(JSON.stringify(proficiency)),
    proficiency,
  )
  // 壊れた入力は無害化する
  assert.equal(parseProgressExport('not json'), null)
  assert.equal(parseProgressExport(''), null)
  assert.deepEqual(parseProgressExport('[1,2,3]'), {})
  assert.deepEqual(
    parseProgressExport('{"A":{"correct":"x","attempts":1}}'),
    {},
  )
  assert.equal(countProficiencyRecords(proficiency), 1)
  assert.equal(countProficiencyRecords({}), 0)
}

{
  // 合わせ方: 生徒ごとに大きい方。どの順で何度合わせても同じ結果になる。
  const entry = (correct: number, attempts: number, streak: number) => ({
    correct,
    attempts,
    streak,
  })
  assert.deepEqual(
    mergeProficiency(
      { A: entry(16, 20, 2), B: entry(0, 3, 0), C: entry(1, 1, 1) },
      { A: entry(6, 15, 0), B: entry(1, 2, 1), D: entry(2, 2, 2) },
    ),
    {
      A: entry(16, 25, 0),
      B: entry(1, 4, 0),
      C: entry(1, 1, 1),
      D: entry(2, 2, 2),
    },
  )
  // 片方で正解、もう片方で誤答した生徒は、合わせても復習の対象に残る
  assert.equal(
    needsReviewEntry(
      mergeProficiency({ A: entry(1, 1, 1) }, { A: entry(0, 1, 0) }).A,
    ),
    true,
  )

  const names = ['A', 'B', 'C']
  const randomMap = (): ProficiencyMap =>
    Object.fromEntries(
      names
        .filter(() => Math.random() < 0.8)
        .map((name) => {
          const attempts = Math.floor(Math.random() * 5)
          const correct = Math.floor(Math.random() * (attempts + 1))
          const streak = Math.floor(Math.random() * (correct + 1))
          return [name, entry(correct, attempts, streak)]
        }),
    )
  for (let i = 0; i < 2000; i += 1) {
    const [a, b, c] = [randomMap(), randomMap(), randomMap()]
    const ab = mergeProficiency(a, b)
    assert.deepEqual(ab, mergeProficiency(b, a))
    assert.deepEqual(mergeProficiency(ab, b), ab)
    assert.deepEqual(
      mergeProficiency(ab, c),
      mergeProficiency(a, mergeProficiency(b, c)),
    )
    for (const merged of Object.values(ab)) {
      assert.ok(merged.streak <= merged.correct)
      assert.ok(merged.correct <= merged.attempts)
    }
    // 共通の記録から分かれた 2 台。続きを答えた方がそのまま残り、
    // 実際に答えた回数を超えない
    const answers = Array.from({ length: 6 }, () => Math.random() < 0.6)
    const play = (from: ProficiencyMap['A'], results: boolean[]) =>
      results.reduce(
        (current, isCorrect) => applyAnswerToEntry(current, isCorrect),
        from,
      )
    const base = play(entry(0, 0, 0), answers.slice(0, 2))
    const left = play(base, answers.slice(2, 4))
    const right = play(base, answers.slice(4))
    assert.deepEqual(mergeProficiency({ A: base }, { A: left }), { A: left })
    const both = mergeProficiency({ A: left }, { A: right }).A
    assert.ok(both.attempts <= answers.length)
    assert.ok(both.correct <= answers.filter(Boolean).length)
  }
}

{
  // クラウド同期の流れ。1つの保存先を、複数の端末が使う。
  const createServer = (initial: ProficiencyMap | null = null) => {
    const server = {
      payload: initial && {
        updatedAt: '2026-01-01T00:00:00.000Z',
        proficiency: initial,
      },
      online: true,
      pushCount: 0,
    }
    return server
  }
  type Server = ReturnType<typeof createServer>
  const createDevice = (server: Server, initial: ProficiencyMap = {}) => {
    const device = {
      records: initial,
      current: true,
      /** クラウドを読み終える直前に起きること(回答や初期化)。 */
      whileFetching: () => {},
      answer: (name: string, isCorrect: boolean) => {
        device.records = {
          ...device.records,
          [name]: applyAnswerToEntry(device.records[name], isCorrect),
        }
      },
      sync: (push = true, keepUpdatedAt = false) =>
        syncProgress(
          {
            fetchRemote: async () => {
              if (!server.online) throw new Error('offline')
              device.whileFetching()
              return server.payload && structuredClone(server.payload)
            },
            pushRemote: async (payload) => {
              if (!server.online) throw new Error('offline')
              server.pushCount += 1
              server.payload = structuredClone(payload)
            },
            getLocal: () => device.records,
            setLocal: (map) => {
              device.records = map
            },
            isCurrent: () => device.current,
            now: () => '2026-02-01T00:00:00.000Z',
          },
          { push, keepUpdatedAt },
        ),
    }
    return device
  }
  const attemptsOf = (map: ProficiencyMap | undefined, name: string) =>
    map?.[name]?.attempts ?? 0

  // 2台で交互に遊んでも、別の端末が保存した記録は消えない
  {
    const server = createServer()
    const phone = createDevice(server)
    const pc = createDevice(server)
    phone.answer('アル', true)
    await phone.sync()
    pc.answer('ヒナ', false)
    await pc.sync()
    phone.answer('ミカ', true)
    await phone.sync()
    await pc.sync()
    for (const name of ['アル', 'ヒナ', 'ミカ']) {
      assert.equal(attemptsOf(server.payload?.proficiency, name), 1)
      assert.equal(attemptsOf(phone.records, name), 1)
      assert.equal(attemptsOf(pc.records, name), 1)
    }
  }

  // 新しい端末でコードだけ入れて遊んでも、クラウドの記録は残り、手元にも入る
  {
    const server = createServer({
      アル: { correct: 9, attempts: 10, streak: 3 },
    })
    const fresh = createDevice(server)
    fresh.answer('アル', false)
    fresh.answer('ヒナ', true)
    await fresh.sync()
    assert.equal(attemptsOf(server.payload?.proficiency, 'アル'), 10)
    assert.equal(attemptsOf(server.payload?.proficiency, 'ヒナ'), 1)
    // 書き戻しているので、次に解いた分は 11 回目として数えられる
    fresh.answer('アル', true)
    await fresh.sync()
    assert.equal(attemptsOf(server.payload?.proficiency, 'アル'), 11)
  }

  // 読めなかったときは送らない。つながったときに、答えた分が届く
  {
    const server = createServer({
      アル: { correct: 5, attempts: 5, streak: 5 },
    })
    const device = createDevice(server)
    device.answer('ヒナ', true)
    server.online = false
    await assert.rejects(device.sync())
    assert.equal(server.pushCount, 0)
    assert.equal(attemptsOf(device.records, 'ヒナ'), 1)
    server.online = true
    await device.sync()
    assert.equal(attemptsOf(server.payload?.proficiency, 'アル'), 5)
    assert.equal(attemptsOf(server.payload?.proficiency, 'ヒナ'), 1)
  }

  // 通信を待つ間に答えた分も消えない
  {
    const server = createServer({
      アル: { correct: 1, attempts: 1, streak: 1 },
    })
    const device = createDevice(server)
    device.whileFetching = () => device.answer('ヒナ', true)
    await device.sync()
    assert.equal(attemptsOf(device.records, 'ヒナ'), 1)
    assert.equal(attemptsOf(server.payload?.proficiency, 'ヒナ'), 1)
  }

  // 待つ間に初期化やコードの変更があれば、どちらにも書かない
  {
    const server = createServer({
      アル: { correct: 1, attempts: 1, streak: 1 },
    })
    const device = createDevice(server)
    device.whileFetching = () => {
      device.current = false
      device.records = {}
    }
    assert.deepEqual(await device.sync(), { status: 'cancelled' })
    assert.deepEqual(device.records, {})
    assert.equal(server.pushCount, 0)
  }

  // 差が無ければ送らない。読込だけのときも送らない
  {
    const server = createServer({
      アル: { correct: 1, attempts: 1, streak: 1 },
    })
    // 起動時に作られる 0 件の行は、差とみなさない
    const device = createDevice(server, mergeWithStudents({}, ['アル', 'ヒナ']))
    await device.sync()
    assert.equal(server.pushCount, 0)
    assert.equal(attemptsOf(device.records, 'アル'), 1)
    device.answer('ヒナ', true)
    await device.sync(false)
    assert.equal(server.pushCount, 0)
    await device.sync()
    assert.equal(server.pushCount, 1)
  }

  // 起動時に送っても更新時刻は進めない。2.0.x の端末に置き換えを促さないため
  {
    const server = createServer({
      アル: { correct: 1, attempts: 1, streak: 1 },
    })
    const before = server.payload?.updatedAt
    const device = createDevice(server)
    device.answer('ヒナ', true)
    await device.sync(true, true)
    assert.equal(server.pushCount, 1)
    assert.equal(attemptsOf(server.payload?.proficiency, 'ヒナ'), 1)
    assert.equal(server.payload?.updatedAt, before)
    device.answer('ヒナ', true)
    await device.sync()
    assert.notEqual(server.payload?.updatedAt, before)

    // クラウドに記録が無ければ、今の時刻を使う
    const empty = createServer()
    const first = createDevice(empty)
    first.answer('アル', true)
    await first.sync(true, true)
    assert.equal(empty.payload?.updatedAt, '2026-02-01T00:00:00.000Z')
  }
}

{
  // 取得の応答。「まだ無い」と「読めない」を取り違えない
  const proficiency = { A: { correct: 1, attempts: 2, streak: 0 } }
  const json = JSON.stringify({
    updatedAt: '2026-08-16T00:00:00Z',
    proficiency,
  })
  assert.deepEqual(readSyncResponse({ found: true, json })?.proficiency, {
    A: { correct: 1, attempts: 2, streak: 0 },
  })
  assert.equal(readSyncResponse({ found: false }), null)
  // コードを発行した直後の行
  assert.equal(readSyncResponse({ found: true, json: '' }), null)
  for (const broken of [
    null,
    [],
    'text',
    { found: true, json: '{"updatedAt":' },
    { found: true, json: '{}' },
    { found: true, proficiency: 'x' },
    { found: false, error: 'invalid code' },
    { ok: false, error: 'busy' },
  ]) {
    assert.throws(() => readSyncResponse(broken), JSON.stringify(broken))
  }
}

{
  // GAS は失敗しても HTTP 200 を返す。成功と取り違えない
  const originalFetch = globalThis.fetch
  const storage = new Map([
    ['bluaka-title-call-quiz2.syncEndpoint.v1', 'https://example.test/exec'],
  ])
  const globals = globalThis as { localStorage?: unknown }
  const originalStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    'localStorage',
  )
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => storage.get(key) ?? null },
  })
  const payload = { updatedAt: '2026-08-16T00:00:00Z', proficiency: {} }
  const respond = (body: string, status = 200) => {
    globalThis.fetch = async () => new Response(body, { status })
  }
  try {
    respond('{"ok":true,"updatedAt":"2026-08-16T00:00:00Z"}')
    await pushRemoteProgress('0v9wr3km2p', payload)
    respond('{"ok":false,"error":"busy"}')
    await assert.rejects(pushRemoteProgress('0v9wr3km2p', payload), /busy/)
    respond('<!DOCTYPE html><title>エラー</title>')
    await assert.rejects(pushRemoteProgress('0v9wr3km2p', payload))
    await assert.rejects(fetchRemoteProgress('0v9wr3km2p'))
    respond('', 500)
    await assert.rejects(pushRemoteProgress('0v9wr3km2p', payload), /500/)
  } finally {
    globalThis.fetch = originalFetch
    if (originalStorage) {
      Object.defineProperty(globalThis, 'localStorage', originalStorage)
    } else {
      delete globals.localStorage
    }
  }
}

{
  assert.equal(isValidSyncCode('0v9wr3km2p'), true)
  assert.equal(isValidSyncCode('  0V9WR3KM2P  '), true)
  assert.equal(isValidSyncCode('short'), false)
  assert.equal(isValidSyncCode('0v9wr3km2p7'), false)
  assert.equal(isValidSyncCode('3f0c1a2b-4d5e-4f60-8a9b-0c1d2e3f4a5b'), false)
  assert.equal(isValidSyncCode(''), false)
  // 弱いコード: 数字だけ(電話番号・日付)、英字だけ(英単語・名前)は弾く。
  assert.equal(isValidSyncCode('2026010101'), false)
  assert.equal(isValidSyncCode('basketball'), false)

  assert.equal(
    isValidSyncEndpointUrl('https://script.google.com/macros/s/XXXX/exec'),
    true,
  )
  assert.equal(isValidSyncEndpointUrl('  https://example.com/sync  '), true)
  assert.equal(isValidSyncEndpointUrl('http://example.com/sync'), false)
  assert.equal(isValidSyncEndpointUrl('script.google.com/macros'), false)
  assert.equal(isValidSyncEndpointUrl(''), false)

  const payload = parseSyncPayload({
    updatedAt: '2026-08-16T00:00:00.000Z',
    proficiency: { A: { correct: 1, attempts: 2 } },
  })
  assert.deepEqual(payload?.proficiency, {
    A: { correct: 1, attempts: 2, streak: 0 },
  })
  // シートの生値が文字列で返る形にも対応する
  const wrapped = parseSyncPayload({
    json: JSON.stringify({
      updatedAt: '2026-08-16T00:00:00.000Z',
      proficiency: { A: { correct: 1, attempts: 2 } },
    }),
  })
  assert.equal(wrapped?.updatedAt, '2026-08-16T00:00:00.000Z')
  assert.equal(parseSyncPayload(null), null)
  assert.equal(parseSyncPayload({}), null)
  assert.equal(parseSyncPayload({ json: 'broken' }), null)
}

{
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(2048), '2 KB')
  assert.equal(formatBytes(1024 * 1024), '1.0 MB')
  assert.equal(formatBytes(12.34 * 1024 * 1024), '12.3 MB')
  assert.equal(formatBytes(-1), '-')
  assert.equal(formatBytes(Number.NaN), '-')
}

{
  const manifest = normalizeCacheManifest({
    version: '123',
    totalSize: 999999,
    files: [
      { path: 'audio/10005/hoshino_title.g1.mp3', size: 100 },
      { path: 'image/10005.webp', size: 200 },
      { path: '', size: 300 },
      { path: 'broken-size.bin', size: 'x' },
      null,
    ],
  })
  assert.ok(manifest)
  assert.equal(manifest.version, '123')
  assert.equal(manifest.files.length, 3)
  // totalSize は宣言値ではなくファイル一覧から再計算する(サイズ不明は 0 扱い)
  assert.equal(manifest.totalSize, 300)

  assert.equal(normalizeCacheManifest(null), null)
  assert.equal(normalizeCacheManifest({ files: [] }), null)
  assert.equal(normalizeCacheManifest({ files: 'broken' }), null)
}

{
  // 壊れた文字列・不正な JSON は null(例外を投げない)
  assert.equal(await decodeSharedQuizPayload('broken'), null)
  assert.equal(await decodeSharedQuizPayload('1.!!!'), null)
  assert.equal(await decodeSharedQuizPayload('0.e30'), null) // {} は定義として不正

  // 現行バージョン(v2)以外は不正扱い(旧v1形式も受け付けない)
  assert.equal(
    normalizeSharedQuizPayload({
      v: 1,
      title: '',
      mode: 'multiple-choice',
      ids: [1],
    }),
    null,
  )
  assert.equal(
    normalizeSharedQuizPayload({ v: 99, q: [{ t: 'i', a: 1 }] }),
    null,
  )
}

{
  // URL の組み立てとハッシュからの取り出し
  const url = buildSharedQuizUrl('https://example.com/', '1.abc-_')
  assert.equal(url, 'https://example.com/#c=1.abc-_')
  assert.equal(extractSharedQuizParam('#c=1.abc-_'), '1.abc-_')
  assert.equal(extractSharedQuizParam('c=1.abc-_'), '1.abc-_')
  assert.equal(extractSharedQuizParam('#other=1'), null)
  assert.equal(extractSharedQuizParam(''), null)
}

{
  // スプレッドシート等からの貼り付け: 区切り文字と表記ゆれを吸収して照合する
  const validNames = ['ホシノ', 'シロコ', 'アル', 'シュン（幼女）']
  const { matched, unmatched } = matchPastedStudentNames(
    'ほしの\nシロコ,アル\tしろこ\n存在しない生徒\n\n',
    validNames,
  )
  assert.deepEqual(matched, ['ホシノ', 'シロコ', 'アル'])
  assert.deepEqual(unmatched, ['存在しない生徒'])
}

{
  // 結果シェア文: タイトル・スコア・ハッシュタグ・URL を含む。全問正解で花丸
  const text = buildResultShareText({
    title: 'アビドス縛り',
    correctCount: 8,
    totalCount: 10,
    url: 'https://example.com/#c=xxx',
  })
  assert.ok(text.includes('「アビドス縛り」'))
  assert.ok(text.includes('8/10問'))
  assert.ok(text.includes('あなたは全員わかりますか？'))
  assert.ok(text.includes('#ブルアカタイトルコールクイズ'))
  assert.ok(text.endsWith('https://example.com/#c=xxx'))
  assert.ok(!text.includes('正答率'))
  assert.ok(!text.includes('花丸'))

  const perfectText = buildResultShareText({
    title: null,
    correctCount: 10,
    totalCount: 10,
    url: 'https://example.com/',
  })
  assert.ok(perfectText.includes('タイトルコールクイズ'))
  assert.ok(perfectText.includes('花丸'))

  const intentUrl = buildTweetIntentUrl('テスト #タグ')
  assert.ok(intentUrl.startsWith('https://twitter.com/intent/tweet?text='))
  assert.ok(intentUrl.includes(encodeURIComponent('#タグ')))
}

// --- v2(手作り問題)の検証・往復 ---
{
  const raw = {
    v: 2,
    title: `  ${'あ'.repeat(50)}`,
    author: 'A'.repeat(30),
    desc: '説明',
    shuffle: true,
    q: [
      { t: 'c', a: 10005, o: [10008, 10008, 10005, -1, 10012] }, // 重複・正解・不正IDは除去
      { t: 'c', a: 10005, o: [] }, // 誤答ゼロ(ランダム枠も無し)は捨てる
      { t: 'c', a: 10005, o: [], r: 99 }, // ランダム枠は上限7でクランプ
      { t: 'm', e: [10005, 20005, 30005] },
      { t: 'm', e: [10005] }, // 対象不足は捨てる
      { t: 'i', a: 10014, lu: true, clip: 'aru_title.g2' },
      { t: 'i', a: 10014, clip: '../etc/passwd' }, // 不正なクリップ参照は落とす
      { t: 'x', a: 1 }, // 未知の形式は捨てる
    ],
  }
  const normalized = normalizeSharedQuizPayload(raw)
  if (normalized?.v !== 2) {
    throw new Error('v2 として解釈されるべき')
  }
  assert.equal(normalized.title.length, 40)
  assert.equal(normalized.author?.length, 20)
  assert.equal(normalized.shuffle, true)
  assert.deepEqual(normalized.q, [
    { t: 'c', a: 10005, o: [10008, 10012] },
    { t: 'c', a: 10005, o: [], r: 7 },
    { t: 'm', e: [10005, 20005, 30005] },
    { t: 'i', a: 10014, lu: true, clip: 'aru_title.g2' },
    { t: 'i', a: 10014 },
  ])
  assert.equal(summarizeQuestionTypes(normalized.q), '択一2・マッチ1・入力2')

  // 往復
  const encoded = await encodeSharedQuizPayload(normalized)
  assert.match(encoded, /^[0-9A-Za-z._-]+$/)
  assert.deepEqual(await decodeSharedQuizPayload(encoded), normalized)

  // 全問不正なら null
  assert.equal(normalizeSharedQuizPayload({ v: 2, q: [{ t: 'c' }] }), null)
}

// --- 出題プランの解決(ID照合・スキップ・クリップ固定) ---
{
  const planClip = (
    ownerId: number,
    clipId: string,
    generation = 1,
  ): TitleCallClip => ({
    clipId,
    generation,
    file: `audio/${ownerId}/${clipId}.g${generation}.mp3`,
    ownerId,
  })
  const planEntry = (
    id: number,
    name: string,
    clips: TitleCallClip[],
  ): QuizEntry => ({
    Name: name,
    MemberIds: [id],
    PrimaryId: id,
    TitleCalls: clips,
    ImageIds: [id],
    DefaultOrder: id,
    NameSortOrder: id,
    CharacterVoice: '',
    Costume: '',
    IsCollaboration: false,
  })
  const entryById = new Map<number, QuizEntry>([
    [1, planEntry(1, 'シロコ', [planClip(1, 'shiroko_title')])],
    [
      2,
      planEntry(2, 'アル', [
        planClip(2, 'aru_title', 1),
        planClip(2, 'aru_title', 2),
      ]),
    ],
    [3, planEntry(3, 'ホシノ', [planClip(3, 'hoshino_title')])],
  ])

  const v2: SharedQuizPayloadV2 = {
    v: 2,
    title: 'テスト',
    q: [
      { t: 'c', a: 1, o: [2, 999] }, // 999 は誤答から除外(問題は生きる)
      { t: 'c', a: 999, o: [1] }, // 正解が消えた問題はスキップ
      { t: 'm', e: [1, 2] },
      { t: 'm', e: [1, 999] }, // 対象が欠けたマッチはスキップ
      { t: 'i', a: 2, lu: true, clip: 'aru_title.g1' },
      { t: 'i', a: 2, clip: 'unknown.g9' }, // 見つからないクリップはランダム扱い
      { t: 'c', a: 3, o: [], r: 2 }, // ランダム誤答だけの択一も出題できる
    ],
  }
  const result = buildChallengePlans(v2, entryById)
  assert.equal(result.skippedCount, 2)
  assert.equal(result.questionSummary, '択一2・マッチ1・入力2')
  assert.deepEqual(result.plans[0], {
    kind: 'choice',
    answerName: 'シロコ',
    wrongNames: ['アル'],
    randomWrongCount: 0,
    fixedClip: null,
  })
  assert.deepEqual(result.plans[4], {
    kind: 'choice',
    answerName: 'ホシノ',
    wrongNames: [],
    randomWrongCount: 2,
    fixedClip: null,
  })
  assert.deepEqual(result.plans[1], {
    kind: 'match',
    entryNames: ['シロコ', 'アル'],
  })
  assert.equal(
    result.plans[2].kind === 'input' && result.plans[2].fixedClip?.generation,
    1,
  )
  assert.equal(
    result.plans[3].kind === 'input' && result.plans[3].fixedClip,
    null,
  )
}

// --- シート形式(1行1問)の取り込みと書き出し ---
{
  const refs = [
    { Name: 'シロコ', PrimaryId: 1 },
    { Name: 'シロコ（水着）', PrimaryId: 2 },
    { Name: 'アル', PrimaryId: 3 },
    { Name: '天童アリス', PrimaryId: 4 },
  ]
  const { questions, errors } = parseQuestionSheetText(
    [
      '択一\tシロコ\tアル', // タブ区切り
      '択一\tシロコ\tアル\tランダム\tランダム', // ランダム誤答枠
      'マッチ, しろこ, シロコ（水着）', // カンマ+かなゆれ
      '入力L, 天童アリス',
      '入力, 知らない生徒', // 行ごとエラー
      '謎形式, シロコ',
      '', // 空行は無視
    ].join('\n'),
    refs,
  )
  assert.deepEqual(questions, [
    { t: 'c', a: 1, o: [3] },
    { t: 'c', a: 1, o: [3], r: 2 },
    { t: 'm', e: [1, 2] },
    { t: 'i', a: 4, lu: true },
  ])
  assert.equal(errors.length, 2)
  assert.match(errors[0], /5行目/)
  assert.match(errors[1], /6行目/)

  // 書き出し→取り込みで往復できる
  const text = buildQuestionSheetText(questions, refs)
  assert.deepEqual(parseQuestionSheetText(text, refs).questions, questions)
}

console.log('All quiz tests passed.')
