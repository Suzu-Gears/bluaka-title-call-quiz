import { once } from 'node:events'
import { createInterface } from 'node:readline'

export type Ask = (question: string) => Promise<string>

/**
 * 入力が閉じていれば、何もしないのと同じ。
 * question() は改行の無い最後の行を捨てるので、line で受ける。
 */
export const askOn =
  (input: NodeJS.ReadableStream, output: NodeJS.WritableStream): Ask =>
  async (question) => {
    const terminal = createInterface({ input, output, prompt: question })
    try {
      terminal.prompt()
      return await Promise.race([
        once(terminal, 'line').then(([line]) => String(line)),
        once(terminal, 'close').then(() => ''),
      ])
    } finally {
      terminal.close()
    }
  }
