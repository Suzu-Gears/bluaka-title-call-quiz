import type { Catalog, Clip, Student } from '../../src/core/catalog'

const clipOf = (id: number, part: Partial<Clip> = {}): Clip => {
  const ref = part.ref ?? `ch${id}_title.g1`
  return { ref, file: `audio/${id}/${ref}.mp3`, image: id, ...part }
}

const student = (
  id: number,
  kind: Student['kind'],
  name: string,
  part: Partial<Student> = {},
): Student => ({
  id,
  name,
  kind,
  cv: `声優${id}`,
  clips: [clipOf(id)],
  images: [id],
  ...part,
})

/** 形態が 2 つある生徒。 */
const twoForms = (id: number) => ({
  images: [id, id + 1],
  otherIds: [id + 1],
})

/**
 * 試験用の架空の生徒。どれも、試験のどこかで要る特徴のために 1 人ずつ書いてある。
 * 5 桁で 1 か 2 から始まる Id は、配ってある挑戦状の URL（challenges.json）が指すもの。
 */
export const catalog: Catalog = {
  schema: 1,
  builtAt: '2026-01-01T00:00:00.000Z',
  students: [
    student(50001, 'normal', 'イチコ'),
    student(50002, 'normal', 'アオイロ'),
    student(50003, 'normal', 'ニイナ'),
    student(50004, 'normal', 'ミツエ'),
    student(50005, 'normal', 'ヤエコ'),
    student(10005, 'normal', 'ナナセ'),
    student(10010, 'normal', 'ヨツバ'),
    student(10011, 'normal', 'ムツエ'),
    // 声優が代わり、声が 2 つある
    student(10017, 'normal', 'イツコ', {
      clips: [
        clipOf(10017, {
          ref: 'cherino_title.g1',
          label: '初代',
          cv: '前の声優',
        }),
        clipOf(10017, { ref: 'cherino_title.g2', label: '現行' }),
      ],
    }),
    student(10100, 'normal', 'ヨツバ＊クロ'),
    student(13004, 'normal', 'ココノ'),
    student(13008, 'normal', 'トオコ'),
    student(23005, 'normal', 'サンゴロウ'),
    student(10024, 'costume', 'ヨツバ（サイクリング）'),
    student(20027, 'costume', 'ヨツバ（水着）', {
      reading: 'ヨツバ（ミズギ）',
    }),
    // 形態が 2 つで、声は 1 つ
    student(60001, 'costume', 'ナナセ（夜会）', {
      reading: 'ナナセ（ヤカイ）',
      ...twoForms(60001),
    }),
    // 形態が 2 つで、声も 2 つ
    student(60003, 'costume', 'ムツエ（水着）', {
      reading: 'ムツエ（ミズギ）',
      ...twoForms(60003),
      clips: [clipOf(60003), clipOf(60004)],
    }),
    student(10025, 'costume', 'ムツエ（ドレス）'),
    student(70001, 'collab', '試験ハナコ', { reading: 'シケンハナコ' }),
    student(70002, 'collab', '架空太郎', { reading: 'カクウタロウ' }),
    student(70003, 'collab', '見本次郎', { reading: 'ミホンジロウ' }),
    student(70004, 'collab', '仮名三郎', { reading: 'カメイサブロウ' }),
  ],
}

/**
 * 大人数が要る試験のための、count 人とその別衣装。
 * 2 人に 1 人は水着、4 人に 1 人は正月もある。
 */
export const crowdOf = (count: number): Student[] =>
  Array.from({ length: count }, (_, i) => i + 1).flatMap((n) => [
    student(n, 'normal', `ナナシ${n}`),
    ...(n % 2 === 0
      ? [student(100000 + n, 'costume', `ナナシ${n}（水着）`)]
      : []),
    ...(n % 4 === 0
      ? [student(200000 + n, 'costume', `ナナシ${n}（正月）`)]
      : []),
  ])
