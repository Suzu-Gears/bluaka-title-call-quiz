/** 文と画像を、アプリの外へ渡す。 */

/** コピーできたら true。 */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** コピーできたら true。 */
export const copyImage = async (image: File): Promise<boolean> => {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ [image.type]: image }),
    ])
    return true
  } catch {
    return false
  }
}

/**
 * 端末の共有の画面を使えるか。
 * パソコンの共有の画面からは投稿できる先がほとんど無いので、指で使う端末に限る。
 */
export const canShare = (image: File): boolean =>
  window.matchMedia('(pointer: coarse)').matches &&
  navigator.canShare?.({ files: [image] }) === true

/** 共有の画面を開く。開けなければ false。選ばずに閉じたときは true。 */
export const share = async (text: string, image: File): Promise<boolean> => {
  try {
    await navigator.share({ files: [image], text })
    return true
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError'
  }
}

export const saveFile = (file: File): void => {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  // Safari は、押した後しばらくしてから中身を取りに来る
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** X の投稿の画面。画像は付けられない。 */
export const postUrl = (text: string): string =>
  `https://x.com/intent/post?text=${encodeURIComponent(text)}`

/** このページの URL。# も ? も付かない。 */
export const pageUrl = (): string => location.origin + location.pathname
