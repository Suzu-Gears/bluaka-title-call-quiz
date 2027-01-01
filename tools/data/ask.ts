import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'

export type Ask = (question: string) => Promise<string>

/** 端末で聞く。 */
export const askUser: Ask = async (question) => {
  const terminal = createInterface({ input: stdin, output: stdout })
  const answer = await terminal.question(question)
  terminal.close()
  return answer
}
