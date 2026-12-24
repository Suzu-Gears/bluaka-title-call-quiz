/** 全角を 1、半角を 0.55 と数えた長さ。1 行に収まる字の大きさを決めるのに使う */
export const textLength = (text: string): number =>
  [...text].reduce((sum, char) => sum + (char <= '\u00ff' ? 0.55 : 1), 0)
