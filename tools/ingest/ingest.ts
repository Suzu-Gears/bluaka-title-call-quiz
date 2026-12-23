import {
  formsOf,
  imageFile,
  isVoiceFile,
  parseFile,
  type ClipRecord,
  type Ledger,
  type Overrides,
  type StudentRecord,
} from '../data/ledger'
import { md5 } from '../data/md5'
import type { Media } from '../data/media'
import { inParallel } from '../data/run'
import { decode, isSameRecording, measure, toMp3 } from './audio'
import { applyChanges, type Change } from './change'
import {
  checkOverrides,
  describeMissing,
  findWork,
  idsOf,
  latestClips,
  reviewVoice,
  type LatestClip,
  type Newcomer,
} from './plan'
import {
  getImage,
  getVoice,
  readEnglishNames,
  readSnapshot,
  voiceMd5,
  voiceUrl,
  type SchaleStudent,
  type Snapshot,
} from './schale'
import { Unreadable, type Web } from './web'
import { findTitleCall } from './wiki'

export interface Input {
  ledger: Ledger
  overrides: Overrides
  web: Web
  media: Media
  /** 日本時間の日付。 */
  today: string
}

export interface Result {
  changes: Change[]
  /** 知っておくとよいだけのこと。 */
  notes: string[]
  /** 人が決めるか、直すこと。 */
  troubles: string[]
}

/** 1 回の実行の間だけ覚えておくこと。 */
interface Run extends Input, Result {
  snapshot: Snapshot
  /** 置いてあるファイル → 中身の MD5。 */
  stored: Map<string, string>
  /** 展開した波形。同じ音声を何度も展開しないため。 */
  waves: Map<string, Float32Array>
  /** wiki のページを探すときに初めて読む。 */
  englishNames?: ReturnType<typeof readEnglishNames>
}

interface Voice {
  student: StudentRecord
  /** SchaleDB での Id。 */
  owner: number
  clipId: string
  bytes: Uint8Array
  from: ClipRecord['from']
  url: string
  review: string[]
}

/** 目録と取得元を比べ、足りないものを取って置き、目録の変え方を返す。 */
export const ingest = async (input: Input): Promise<Result> => {
  const { ledger, overrides, web, media, today } = input
  const snapshot = await readSnapshot(web)
  const stored = await media.list()
  const work = findWork({
    ledger,
    overrides,
    snapshot,
    stored: new Set(stored.keys()),
    today,
  })
  const run: Run = {
    ...input,
    snapshot,
    stored,
    waves: new Map(),
    changes: [...work.edits],
    notes: [...work.notes],
    troubles: [...work.troubles],
  }

  for (const newcomer of work.newcomers) {
    await attempt(run, newcomer.record, () => addNewcomer(run, newcomer))
  }
  for (const image of work.images) {
    await attempt(run, image, () => placeImage(run, image.id))
  }
  for (const { student, review } of work.silent) {
    const ids = idsOf(student, overrides)
    const sources = snapshot.students.filter(({ id }) => ids.includes(id))
    await attempt(run, student, () => findVoices(run, student, sources, review))
  }
  for (const { student, clipId } of work.extras) {
    await attempt(run, student, () => addExtra(run, student, clipId))
  }
  for (const latest of await findReplaced(run, work.recheck)) {
    await attempt(run, latest.student, () => replaceClip(run, latest))
  }

  const troubles = [
    ...describeMissing(work.missing.filter((file) => !stored.has(file))),
    ...run.troubles,
    ...checkOverrides(
      applyChanges(ledger, run.changes),
      overrides,
      stored.keys(),
    ),
  ]
  return { changes: run.changes, notes: run.notes, troubles }
}

/** 読めなかった 1 件は飛ばして、ほかを続ける。 */
const attempt = async (
  run: Run,
  { id, name }: { id: number; name: string },
  job: () => Promise<void>,
) => {
  try {
    await job()
  } catch (error) {
    if (!(error instanceof Unreadable)) {
      throw error
    }
    run.troubles.push(`${name}（${id}）: ${error.message}`)
  }
}

/** 画像がそろうまで足さない。音声だけが無い生徒は、音声待ちとして先に載せる。 */
const addNewcomer = async (run: Run, newcomer: Newcomer) => {
  const { record, sources, review } = newcomer
  for (const id of formsOf(record)) {
    await placeImage(run, id)
  }
  run.changes.push({ kind: 'add', record, review })
  await attempt(run, record, () => findVoices(run, record, sources, review))
}

const placeImage = async (run: Run, id: number) => {
  const file = imageFile(id)
  if (run.stored.has(file)) {
    return
  }
  const image = await getImage(run.web, id)
  if (!image) {
    throw new Unreadable('画像がまだ SchaleDB に無いので、足していません')
  }
  await place(run, file, image)
}

/** SchaleDB が第一。どの形態の分も無いときだけ wiki を見る。 */
const findVoices = async (
  run: Run,
  student: StudentRecord,
  sources: SchaleStudent[],
  review: string[],
) => {
  const ids = sources.map(({ id }) => id)
  const listed = [...run.snapshot.voices].filter(([, voice]) =>
    ids.includes(voice.student),
  )
  const reasons =
    review.length === 0 && listed.length > 1
      ? [
          `音声が ${listed.length} 本ある。形態が分かれる生徒かもしれないので、だれの声かを確かめる`,
        ]
      : review
  let found = false
  for (const [clipId] of listed) {
    found = (await addListed(run, student, clipId, reasons)) || found
  }
  if (found) {
    return
  }
  const [source] = sources
  const titleCall = await askWiki(run, student, source)
  if (!titleCall) {
    run.notes.push(`${student.name} は音声待ちです`)
    return
  }
  await addVoice(run, {
    student,
    owner: source.id,
    clipId: listed[0]?.[0] ?? `${source.devName.toLowerCase()}_title`,
    bytes: await toMp3(titleCall.bytes),
    from: 'wiki',
    url: titleCall.page,
    review,
  })
}

const askWiki = async (
  run: Run,
  student: StudentRecord,
  { id }: SchaleStudent,
) => {
  run.englishNames ??= readEnglishNames(run.web)
  const english = (await run.englishNames).get(id) ?? ''
  const wiki = run.overrides.students[student.id]?.wiki
  return findTitleCall(run.web, { id, english, wiki }, run.today)
}

const addExtra = async (run: Run, student: StudentRecord, clipId: string) => {
  await addListed(run, student, clipId, [
    '既に声のある生徒に、別の音声が増えた。何の声かを聴いて確かめる',
  ])
}

/** voice.json に載っている音声を足す。載っていても、まだ置かれていなければ false。 */
const addListed = async (
  run: Run,
  student: StudentRecord,
  clipId: string,
  review: string[],
) => {
  const { path, student: owner } = run.snapshot.voices.get(clipId)!
  const bytes = await getVoice(run.web, path)
  if (!bytes) {
    return false
  }
  await addVoice(run, {
    student,
    owner,
    clipId,
    bytes,
    from: 'schaledb',
    url: voiceUrl(path),
    review,
  })
  return true
}

/** SchaleDB のファイルが、前に確かめたときから変わった音声。 */
const findReplaced = async (run: Run, clips: LatestClip[]) => {
  const replaced = new Set<LatestClip>()
  const failures: string[] = []
  await inParallel(clips, async (latest) => {
    const { path } = run.snapshot.voices.get(latest.clipId)!
    try {
      const schaledbMd5 = await voiceMd5(run.web, path)
      if (schaledbMd5 && schaledbMd5 !== latest.clip.schaledbMd5) {
        replaced.add(latest)
      }
    } catch (error) {
      if (!(error instanceof Unreadable)) {
        throw error
      }
      failures.push(error.message)
    }
  })
  if (failures.length > 0) {
    run.troubles.push(
      `今ある音声のうち ${failures.length} 本は、録り直されていないかを確かめられませんでした。次に動かしたときに、また確かめます。${failures[0]}`,
    )
  }
  return clips.filter((latest) => replaced.has(latest))
}

/** 中身が同じ録音なら MD5 だけを直し、違えば録り直しとして足す。 */
const replaceClip = async (run: Run, { student, clip, clipId }: LatestClip) => {
  const { path } = run.snapshot.voices.get(clipId)!
  const bytes = await getVoice(run.web, path)
  if (!bytes) {
    return
  }
  const { file } = clip
  if (isSameRecording(await decode(bytes), await waveOf(run, file))) {
    run.changes.push({
      kind: 'confirm',
      id: student.id,
      file,
      schaledbMd5: md5(bytes),
      review: [],
    })
    return
  }
  await addVoice(run, {
    student,
    owner: parseFile(file).folder,
    clipId,
    bytes,
    from: 'schaledb',
    url: voiceUrl(path),
    review: ['録り直し。SchaleDB の音声が、今の音声と違う録音になった'],
  })
}

const addVoice = async (run: Run, voice: Voice) => {
  const { student, clipId, bytes, from, url } = voice
  const wave = await decode(bytes)
  const file = await nameVoice(run, voice, wave)
  const { students } = applyChanges(run.ledger, run.changes)
  const holder = students.find(({ clips }) =>
    clips.some((clip) => clip.file === file),
  )
  if (holder && holder.id !== student.id) {
    run.notes.push(`${student.name} の ${clipId} は、${holder.name}の音声です`)
  }
  if (holder) {
    return
  }
  const { stored, overrides } = run
  const { ref } = parseFile(file)
  if (overrides.clips[ref]?.exclude) {
    // 断った録音も置いておく。同じ名前で別の録音が来たときに、見分けられるように
    if (!stored.has(file)) {
      await place(run, file, bytes)
      run.troubles.push(
        `${student.name} の ${ref} は断ってあるので足しません。断った後に別の録音へ替わっていないか、${url} を聴いて確かめてください。別の録音なら overrides.json の clips["${ref}"] を消すと、次に動かしたときに足すものとして出ます`,
      )
    }
    return
  }
  const own = students.find(({ id }) => id === student.id)!
  const twin = await findTwin(run, own, clipId, wave)
  if (twin) {
    run.notes.push(`${clipId} は、${twin}と同じ録音なので足しません`)
    return
  }
  const review = [
    ...voice.review,
    ...reviewVoice(measure(wave), await findSame(run, students, wave)),
  ]
  const leftOut = findLeftOut(run, own, file)
  if (review.length === 0 && leftOut) {
    review.push(
      `似た音声（${leftOut}）が前からある。断ったものと同じ声でないかを確かめる`,
    )
  }
  if (!run.stored.has(file)) {
    await place(run, file, bytes)
  }
  run.waves.set(file, wave)
  const clip: ClipRecord = {
    file,
    from,
    ...(from === 'schaledb' && { schaledbMd5: md5(bytes) }),
  }
  run.changes.push({ kind: 'voice', id: student.id, clip, url, review })
}

/** 同じ中身が既に置いてあればその名前、無ければ次の世代の名前。上書きはしない。 */
const nameVoice = async (
  run: Run,
  { student, owner, clipId, bytes, from }: Voice,
  wave: Float32Array,
) => {
  const sum = md5(bytes)
  let newest = 0
  for (const [file, storedSum] of run.stored) {
    if (!isVoiceFile(file) || parseFile(file).clipId !== clipId) {
      continue
    }
    if (
      storedSum === sum ||
      // mp3 にし直すと、CPU や ffmpeg の版の違いで中身が変わることがある
      (from === 'wiki' && isSameRecording(wave, await waveOf(run, file)))
    ) {
      return file
    }
    newest = Math.max(newest, parseFile(file).generation)
  }
  // 画像のある Id に置く。答え合わせの絵は、フォルダの Id で決まる
  const folder = formsOf(student).includes(owner) ? owner : student.id
  return `audio/${folder}/${clipId}.g${newest + 1}.mp3`
}

/** 名前が違うだけで、もう出題している音声。目録に載らず毎回来るので、足さないだけにする。 */
const findTwin = async (
  run: Run,
  student: StudentRecord,
  clipId: string,
  wave: Float32Array,
) => {
  if (student.clips.some(({ file }) => parseFile(file).clipId === clipId)) {
    return undefined
  }
  const asked = student.clips.filter(
    ({ file }) => !run.overrides.clips[parseFile(file).ref]?.exclude,
  )
  const clips = latestClips({ ...student, clips: asked }).map(
    ({ clip }) => clip,
  )
  return findSame(run, [{ ...student, clips }], wave)
}

/** 置いてあるのに、この生徒の目録に無い音声。断ったか、反映されなかったもの。 */
const findLeftOut = (run: Run, student: StudentRecord, file: string) => {
  const { clipId } = parseFile(file)
  const known = [file, ...student.clips.map((clip) => clip.file)]
  return [...run.stored.keys()]
    .filter((other) => isVoiceFile(other) && !known.includes(other))
    .map(parseFile)
    .find(
      (other) =>
        other.clipId === clipId || formsOf(student).includes(other.folder),
    )?.ref
}

/** 同じ録音を持つ生徒を探す。wiki の付け間違いや、2 つの形態で共通の声を見つけるため。 */
const findSame = async (
  run: Run,
  students: StudentRecord[],
  wave: Float32Array,
) => {
  const voices = students
    .flatMap(({ name, clips }) => clips.map(({ file }) => ({ name, file })))
    .filter(({ file }) => run.stored.has(file))
  // 初めの 1 本のときに、全員分をまとめて展開しておく
  await inParallel(voices, ({ file }) => waveOf(run, file))
  const same = voices.find(({ file }) =>
    isSameRecording(wave, run.waves.get(file)!),
  )
  return same && `${same.name}の音声（${parseFile(same.file).ref}）`
}

/** 置いてあるものが壊れていれば、どの音声とも違うものとして扱い、知らせる。 */
const waveOf = async (run: Run, file: string) => {
  const known = run.waves.get(file)
  if (known) {
    return known
  }
  const wave = await decode(await run.media.get(file)).catch(
    (error: unknown) => {
      if (!(error instanceof Unreadable)) {
        throw error
      }
      run.troubles.push(
        `R2 の ${file} が、音声として読めないか、途中が壊れています`,
      )
      return new Float32Array()
    },
  )
  run.waves.set(file, wave)
  return wave
}

const place = async (
  { media, stored }: Run,
  file: string,
  bytes: Uint8Array,
) => {
  await media.put(file, bytes)
  stored.set(file, md5(bytes))
}
