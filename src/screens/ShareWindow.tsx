import { useEffect, useState } from 'react'

import { challengeUrl, type Challenge } from '@/core/challenge'
import {
  canShare,
  copyImage,
  copyText,
  pageUrl,
  postUrl,
  saveFile,
  share,
} from '@/platform/share'
import { drawInvitation } from '@/platform/shareImage'
import { Button } from '@/ui/Button'
import { useToast } from '@/ui/Toast'
import { Window } from '@/ui/Window'

import { summaryOf, titleOf } from './labels'
import css from './ShareWindow.module.css'

export const HASHTAG = '#ブルアカタイトルコールクイズ'

type Props = {
  title: string
  /** 画像と一緒に渡す文。 */
  text: string
  /** 「コピー」で渡すもの。 */
  copy: { label: string; text: string }
  /** 画像を描く。開いたときに 1 回だけ呼ぶ。 */
  draw: () => Promise<File | null>
  onClose: () => void
}

/** 文と画像を渡す。渡す前に、画像を見せる。 */
export const ShareWindow = ({ title, text, copy, draw, onClose }: Props) => {
  const showToast = useToast()
  const [image, setImage] = useState<{ file: File; url: string }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let url = ''
    let closed = false
    void draw().then((file) => {
      if (closed) {
        return
      }
      if (file) {
        url = URL.createObjectURL(file)
        setImage({ file, url })
      } else {
        setFailed(true)
      }
    })
    return () => {
      closed = true
      URL.revokeObjectURL(url)
    }
    // 開いている間に中身は変わらない
  }, [])

  const tell = (done: boolean, message: string, sorry: string) =>
    showToast(done ? message : sorry, { failed: !done })

  const file = image?.file
  // 共有の画面には、画像の保存も X もある。同じことをするボタンを並べない
  const shareable = file !== undefined && canShare(file)
  return (
    <Window
      open
      title={title}
      onClose={onClose}
      actions={
        shareable ? (
          <Button
            variant="primary"
            onClick={async () => {
              if (!(await share(text, file))) {
                showToast('共有できませんでした', { failed: true })
              }
            }}
          >
            共有
          </Button>
        ) : undefined
      }
    >
      <div className={css.share}>
        <div className={css.image}>
          {image ? (
            <img src={image.url} alt="共有する画像" />
          ) : (
            <p role="status">
              {failed ? '画像を作れませんでした' : '画像を作っています'}
            </p>
          )}
        </div>
        <div className={css.buttons}>
          <Button
            variant="plain"
            onClick={async () =>
              tell(
                await copyText(copy.text),
                'コピーしました',
                'コピーできませんでした',
              )
            }
          >
            {copy.label}
          </Button>
          {!shareable && (
            <>
              {file && 'ClipboardItem' in window && (
                <Button
                  variant="plain"
                  onClick={async () =>
                    tell(
                      await copyImage(file),
                      '画像をコピーしました',
                      'コピーできませんでした',
                    )
                  }
                >
                  画像をコピー
                </Button>
              )}
              {file && (
                <Button variant="plain" onClick={() => saveFile(file)}>
                  画像を保存
                </Button>
              )}
              <Button
                variant="plain"
                onClick={() => window.open(postUrl(text), '_blank', 'noopener')}
              >
                Xに投稿
              </Button>
            </>
          )}
        </div>
      </div>
    </Window>
  )
}

type InviteProps = {
  challenge: Challenge
  code: string
  onClose: () => void
}

/** 挑戦状を渡す。 */
export const InviteWindow = ({ challenge, code, onClose }: InviteProps) => {
  const title = titleOf(challenge)
  const url = challengeUrl(pageUrl(), code)
  return (
    <ShareWindow
      title="挑戦状を送る"
      text={`「${title}」に挑戦してみてください！\n${HASHTAG}\n${url}`}
      copy={{ label: 'URLをコピー', text: url }}
      draw={() =>
        drawInvitation({
          ...challenge,
          title,
          summary: summaryOf(challenge.q),
        })
      }
      onClose={onClose}
    />
  )
}
