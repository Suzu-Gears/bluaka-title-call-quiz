/**
 * 開発者ツールを開いた人向けのイースターエッグ。
 *
 * 出題する側が糾弾する筋なので、始めるのは出題中だけ。生徒リストを眺めているだけの
 * 人に絡んでも意味がない。始まったセリフは、出題を離れても最後まで流す。
 *
 * パソコンの Chrome 系では、開いた瞬間に始め、閉じたら黙り、開き直したら後半だけを
 * 流す。ほかのブラウザでは、開いたことを確かめる方法が無いので、出題に入ったときに
 * 一度だけ流す。ブラウザは開く前のログも取っておくので、後から開いても読める。
 */

const VOICE = 'color:#1f446d;font-weight:bold;font-size:13px'
const SHOUT = 'color:#b3261e;font-weight:bold;font-size:16px'
const ROAR = 'color:#b3261e;font-weight:bold;font-size:22px'

/**
 * 次のセリフまでの間は文字数から決める。短い叫びはテンポよく畳みかけ、
 * 長い台詞には読む時間を取る。長すぎる間はだれるので上限で止める。
 */
const BASE_WAIT_MS = 1000
const PER_CHAR_WAIT_MS = 120
const MAX_WAIT_MS = 5000

const waitForText = (text: string): number =>
  Math.min(BASE_WAIT_MS + text.length * PER_CHAR_WAIT_MS, MAX_WAIT_MS)

type Line = [text: string, style: string]

const OPENING: Line[] = [
  ['なんだソレは！？', VOICE],
  ['……ンンッ？', VOICE],
  ['いったい……。', VOICE],
  ['……何なのだ！？', VOICE],
  ['か、開発者ツールッ……！？', VOICE],
  ['そ、そんなものが……どうして……。', VOICE],
  ['音声も、答えも、全部見えてしまうではないかッ！', VOICE],
  ['ルールは？技術者倫理は？\nそんな力に敵うわけがないだろう！？', VOICE],
  ['反則だッッ！', SHOUT],
  ['あんなもの……あんなもの、許されるものか！', SHOUT],
  [
    'そんなのナシだろ……開発者ツールなんて……\nゲームでこれは、ズルだろう……？はあ……？？',
    VOICE,
  ],
]

const ROARING: Line[] = [
  ['こんなの、チートだ……。', VOICE],
  ['チートだ、チート！', SHOUT],
  ['チートだァァァァァッ！', ROAR],
  ['小生の出題を、覗き見るとはァァァァッ！', ROAR],
  ['ノーゲームだ！', SHOUT],
  ['分かったかッ！？', SHOUT],
]

let speech: ReturnType<typeof setTimeout> | undefined

const hush = () => clearTimeout(speech)

/** 順に流す。前のセリフの途中なら、そちらは止める。 */
const say = ([line, ...rest]: readonly Line[]) => {
  hush()
  if (line) {
    const [text, style] = line
    console.log(`%c${text}`, style)
    speech = setTimeout(() => say(rest), waitForText(text))
  }
}

/**
 * 開発者ツールが開いているか。エラーをコンソールに出すと、Chrome は記録のために
 * name を 1 回読み、開いていれば、表示のためにもう 1 回読む（Chrome 158 で確認）。
 * debug で出すので、ふつうの表示には並ばない。
 */
const isInspected = (): boolean => {
  let reads = 0
  const bait = new Error()
  Object.defineProperty(bait, 'name', {
    get: () => {
      reads++
      return 'Error'
    },
  })
  console.debug(bait)
  return reads > 1
}

let hasSpoken = false

/** 2 度目からは、後半だけを流す。 */
const heckle = () => {
  say(hasSpoken ? ROARING : [...OPENING, ...ROARING])
  hasSpoken = true
}

let isOpen = false

const toggle = () => {
  isOpen = !isOpen
  if (isOpen) {
    heckle()
  } else {
    hush()
  }
}

/** 開くのに時間が掛かることがあるので、きっかけの後、この間隔でこの回数だけ見る。 */
const LOOK_EVERY_MS = 500
const LOOKS = 8

let nextLook: ReturnType<typeof setTimeout> | undefined

const look = (left: number) => {
  clearTimeout(nextLook)
  if (left > 0) {
    nextLook = setTimeout(() => {
      if (isInspected() === isOpen) {
        look(left - 1)
      } else {
        toggle()
      }
    }, LOOK_EVERY_MS)
  }
}

const startLooking = () => look(LOOKS)

/**
 * 開け閉めすると、表示領域の大きさが変わるか、別のウィンドウとの間でフォーカスが
 * 移る。調べるたびにログが 1 件残るので、時間を決めて調べ続けることはしない。
 */
const CUES = ['resize', 'blur', 'focus']

/**
 * 開け閉めを調べられるか。userAgentData は Chrome 系にしか無い。スマホは、それだけ
 * では開発者ツールを開けないので含めない。開発者ツールのスマホ表示で途中から値が
 * 変わるので、読むのは最初の 1 回だけにする。
 */
const CAN_TELL =
  (navigator as { userAgentData?: { mobile: boolean } }).userAgentData
    ?.mobile === false

/** 出題に入ったときと、離れたときに呼ぶ。 */
export const heckleInspectors = (inQuiz: boolean): void => {
  if (!CAN_TELL) {
    if (inQuiz && !hasSpoken) {
      heckle()
    }
  } else if (inQuiz) {
    CUES.forEach((cue) => window.addEventListener(cue, startLooking))
    startLooking()
  } else {
    CUES.forEach((cue) => window.removeEventListener(cue, startLooking))
    clearTimeout(nextLook)
  }
}
