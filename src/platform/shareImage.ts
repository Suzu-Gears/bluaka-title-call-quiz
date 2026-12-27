import { splitStudentName } from '@/core/studentName'

import { assetUrl } from './assets'
import stampUrl from './perfect-stamp.webp'

/** 共有する画像を描く。結果の画面と同じ、水色の帯と白い板の見た目にする。 */

const WIDTH = 1200
/** 横長の画像の高さ。X などで、切られずに出る比。 */
const HEIGHT = 630
const FONT = "Aomaru, 'M PLUS Rounded 1c', 'Kosugi Maru', sans-serif"

const INK = '#2d4562'
const SUB = '#5f676b'
const CYAN = '#77ddff'
const PAGE = '#f3fcfd'
const WHITE = '#fff'
const OK = '#3f9f16'
const NG = '#cb1a24'
/** 間違えた問題の、2 枚の下に敷く板。 */
const PAIR = '#dceaf2'

const loadImage = async (url: string): Promise<HTMLImageElement | null> => {
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    return image
  } catch {
    // 1 枚読めないだけで、共有できなくしない
    return null
  }
}

/** 字の種類ごとに分けて読む書体なので、使う字の分を先に読む。 */
const loadFonts = (text: string) =>
  document.fonts.load(`40px ${FONT}`, text).catch(() => [])

type Pen = CanvasRenderingContext2D

const createPen = (height: number): Pen | null => {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = height
  const pen = canvas.getContext('2d')
  if (pen) {
    pen.fillStyle = PAGE
    pen.fillRect(0, 0, WIDTH, height)
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
  }
  return pen
}

const toFile = (pen: Pen): Promise<File | null> =>
  new Promise((resolve) =>
    pen.canvas.toBlob(
      (blob) =>
        resolve(
          blob && new File([blob], 'title-call-quiz.png', { type: blob.type }),
        ),
      'image/png',
    ),
  )

/** 真ん中をそろえて 1 行書く。入らなければ、min まで小さくしてから末尾を省く。 */
const write = (
  pen: Pen,
  text: string,
  {
    x = WIDTH / 2,
    y,
    size,
    min = size,
    width = WIDTH - 120,
    color = INK,
  }: {
    x?: number
    y: number
    size: number
    min?: number
    width?: number
    color?: string
  },
) => {
  pen.fillStyle = color
  const fits = (value: string) => pen.measureText(value).width <= width
  const setSize = (px: number) => (pen.font = `${px}px ${FONT}`)
  setSize(size)
  for (let px = size; px > min && !fits(text); ) {
    px -= 2
    setSize(px)
  }
  let shown = text
  const chars = [...text]
  while (!fits(shown) && chars.length > 1) {
    chars.pop()
    shown = `${chars.join('')}…`
  }
  pen.fillText(shown, x, y)
}

const drawHead = (pen: Pen, logo: HTMLImageElement | null) => {
  pen.fillStyle = WHITE
  pen.fillRect(0, 0, WIDTH, 126)
  if (logo) {
    const width = 460
    const height = (width * logo.height) / logo.width
    pen.drawImage(logo, (WIDTH - width) / 2, 63 - height / 2, width, height)
  }
}

const drawBand = (pen: Pen, y: number, height: number) => {
  pen.fillStyle = CYAN
  pen.fillRect(0, y, WIDTH, height)
}

const drawFoot = (pen: Pen, height: number) =>
  write(pen, location.host, { y: height - 38, size: 28, color: SUB })

const loadLogo = () => loadImage(assetUrl('title-logo-card.png'))

export interface Invitation {
  title: string
  /** 問題の数と種類。 */
  summary: string
  author?: string
  desc?: string
}

export interface ScoreLine {
  correct: number
  total: number
  percent: number
  perfect: boolean
}

const textOf = (score: ScoreLine) => `${score.correct} / ${score.total}`

/** 挑戦状の画像。score があれば、その結果も載せる。答えは載せない。 */
export const drawInvitation = async (
  { title, summary, author, desc }: Invitation,
  score?: ScoreLine,
): Promise<File | null> => {
  const byline = author ? `作者 ${author}` : ''
  const [logo, stamp] = await Promise.all([
    loadLogo(),
    score?.perfect ? loadImage(stampUrl) : null,
    loadFonts(`${title}${summary}${byline}${desc}0123456789/%…`),
  ])
  const pen = createPen(HEIGHT)
  if (!pen) {
    return null
  }
  drawHead(pen, logo)
  drawBand(pen, 134, 190)
  write(pen, title, { y: 229, size: 72, min: 40 })
  if (score) {
    const x = stamp ? WIDTH / 2 - 110 : WIDTH / 2
    write(pen, `${textOf(score)}　${score.percent}%`, { x, y: 418, size: 84 })
    if (stamp) {
      pen.drawImage(stamp, WIDTH / 2 + 200, 334, 170, 170)
    }
    write(pen, [summary, byline].filter(Boolean).join('　'), {
      y: 530,
      size: 30,
      color: SUB,
    })
  } else {
    write(pen, summary, { y: 394, size: 40 })
    write(pen, desc ?? '', { y: 458, size: 34 })
    write(pen, byline, { y: 516, size: 30, color: SUB })
  }
  drawFoot(pen, HEIGHT)
  return toFile(pen)
}

interface Card {
  name: string
  /** スキップしたときは無い。絵の代わりに「？」を描く */
  image?: string
}

export interface ResultCell extends Card {
  /** 間違えたときの、自分の答え */
  mine?: Card
}

const COLUMNS = 6
/** これより多い回では、残りは数だけを書く。 */
const CELLS_MAX = 36
const CELL_WIDTH = 184
const CELL_HEIGHT = 262
const IMAGE_WIDTH = 160
const IMAGE_HEIGHT = (IMAGE_WIDTH * 226) / 200
/** 「正解」と「自分の答え」を書く高さ。 */
const LABEL_HEIGHT = 44
const NAME_LINE = 26

/** 1 行では字が小さくなる衣装名は、画面と同じ所で 2 行に折る。 */
const linesOf = (name: string) =>
  name.length > 8 ? splitStudentName(name) : [name]

const drawMark = (pen: Pen, x: number, y: number, correct: boolean) => {
  pen.beginPath()
  pen.arc(x, y, 23, 0, Math.PI * 2)
  pen.fillStyle = WHITE
  pen.fill()
  pen.strokeStyle = correct ? OK : NG
  pen.lineWidth = 7
  pen.lineCap = 'round'
  pen.beginPath()
  if (correct) {
    pen.arc(x, y, 12, 0, Math.PI * 2)
  } else {
    pen.moveTo(x - 10, y - 10)
    pen.lineTo(x + 10, y + 10)
    pen.moveTo(x + 10, y - 10)
    pen.lineTo(x - 10, y + 10)
  }
  pen.stroke()
}

/** 生徒 1 人の写真、名前、○×。x は真ん中、y は写真の上の端。 */
const drawCard = (
  pen: Pen,
  name: string,
  image: HTMLImageElement | null | undefined,
  { x, y, correct }: { x: number; y: number; correct: boolean },
) => {
  const left = x - IMAGE_WIDTH / 2
  pen.beginPath()
  pen.roundRect(left, y, IMAGE_WIDTH, IMAGE_HEIGHT, 8)
  pen.fillStyle = WHITE
  pen.fill()
  if (image) {
    pen.save()
    pen.clip()
    pen.drawImage(image, left, y, IMAGE_WIDTH, IMAGE_HEIGHT)
    pen.restore()
  }
  pen.lineWidth = 6
  pen.strokeStyle = correct ? '#cbff01' : NG
  pen.stroke()
  if (!image) {
    write(pen, '？', { x, y: y + IMAGE_HEIGHT / 2, size: 72, color: SUB })
  }
  drawMark(pen, left + IMAGE_WIDTH - 6, y + 8, correct)
  linesOf(name).forEach((line, i) =>
    write(pen, line, {
      x,
      y: y + IMAGE_HEIGHT + 28 + i * NAME_LINE,
      size: 26,
      min: 16,
      width: CELL_WIDTH - 8,
    }),
  )
}

/** 間違えた問題は、正解と自分の答えの 2 枚になる。 */
const cardsOf = (cell: ResultCell): Card[] =>
  cell.mine ? [cell, cell.mine] : [cell]

/** 出題順のまま、入る分ずつの行に分ける。 */
const toRows = (cells: readonly ResultCell[]) => {
  const rows: ResultCell[][] = []
  let free = 0
  for (const cell of cells) {
    const span = cardsOf(cell).length
    if (span > free) {
      rows.push([])
      free = COLUMNS
    }
    rows[rows.length - 1].push(cell)
    free -= span
  }
  return rows.map((row) => {
    const cards = row.flatMap(cardsOf)
    const label = cards.length > row.length ? LABEL_HEIGHT : 0
    const folded = cards.some(({ name }) => linesOf(name).length > 1)
    return {
      cells: row,
      width: cards.length * CELL_WIDTH,
      label,
      height: label + CELL_HEIGHT + (folded ? NAME_LINE : 0),
    }
  })
}

/** ふつうのクイズの結果。出た生徒を並べ、間違えた問題には自分の答えも添える。 */
export const drawResult = async (
  score: ScoreLine,
  cells: readonly ResultCell[],
): Promise<File | null> => {
  const shown = cells.slice(0, CELLS_MAX)
  const cards = shown.flatMap(cardsOf)
  const names = cards.map(({ name }) => name).join('')
  const [logo, stamp, loaded] = await Promise.all([
    loadLogo(),
    score.perfect ? loadImage(stampUrl) : null,
    Promise.all(
      cards.map(
        async ({ image }) =>
          image &&
          ((await loadImage(image)) ??
            (await loadImage(assetUrl('default-student-image.webp')))),
      ),
    ),
    loadFonts(`QUIZ CLEAR0123456789/%…ほか問正解自分の答え？${names}`),
  ])
  const images = new Map(cards.map((card, i) => [card, loaded[i] || null]))
  const rows = toRows(shown)
  const top = 344
  const rest = cells.length - shown.length
  const height =
    top +
    rows.reduce((sum, row) => sum + row.height, 0) +
    (rest > 0 ? 50 : 0) +
    80
  const pen = createPen(height)
  if (!pen) {
    return null
  }
  drawHead(pen, logo)
  drawBand(pen, 134, 186)
  write(pen, 'QUIZ CLEAR', { y: 172, size: 34 })
  write(pen, `${textOf(score)}　${score.percent}%`, { y: 252, size: 88 })
  if (stamp) {
    // 印は赤いインクだけの絵なので、白い丸の上に押す
    pen.beginPath()
    pen.arc(1050, 227, 82, 0, Math.PI * 2)
    pen.fillStyle = WHITE
    pen.fill()
    pen.drawImage(stamp, 973, 150, 154, 154)
  }

  let y = top
  for (const row of rows) {
    const cardTop = y + row.label
    // 6 枚に足りない行は、真ん中にそろえる
    let left = (WIDTH - row.width) / 2
    for (const cell of row.cells) {
      const { name, mine } = cell
      const x = left + CELL_WIDTH / 2
      if (mine) {
        // 板の端から離すため、2 枚を内側へ寄せる
        const [a, b] = [x + 4, x + CELL_WIDTH - 4]
        pen.beginPath()
        pen.roundRect(left + 4, y, CELL_WIDTH * 2 - 8, row.height - 24, 14)
        pen.fillStyle = PAIR
        pen.fill()
        write(pen, '正解', { x: a, y: y + 22, size: 24 })
        write(pen, '自分の答え', { x: b, y: y + 22, size: 24 })
        drawCard(pen, name, images.get(cell), {
          x: a,
          y: cardTop,
          correct: true,
        })
        drawCard(pen, mine.name, images.get(mine), {
          x: b,
          y: cardTop,
          correct: false,
        })
      } else {
        drawCard(pen, name, images.get(cell), { x, y: cardTop, correct: true })
      }
      left += cardsOf(cell).length * CELL_WIDTH
    }
    y += row.height
  }
  if (rest > 0) {
    write(pen, `ほか${rest}問`, { y: height - 100, size: 30 })
  }
  drawFoot(pen, height)
  return toFile(pen)
}
