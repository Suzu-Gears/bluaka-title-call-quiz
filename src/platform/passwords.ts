import { pretendToSubmit } from './syncApi'

/** コピーできたら true。 */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

interface PasswordCredentialInit {
  id: string
  password: string
}

/**
 * ブラウザのパスワード管理に、保存を勧めてもらう。
 *
 * Safari は「送信が成功し、パスワードの欄が消え、画面が移った」のを見て勧める。
 * そこで、中身の無い送信をしてから hideForm で欄を消し、移動をまねる。Chrome には
 * 直接頼める。送信できなければ false。
 */
export const offerToSave = async (
  password: string,
  hideForm: () => void,
): Promise<boolean> => {
  if (!(await pretendToSubmit())) {
    return false
  }
  const { PasswordCredential } = window as {
    PasswordCredential?: new (init: PasswordCredentialInit) => Credential
  }
  if (PasswordCredential) {
    const id = 'ブルアカタイトルコールクイズ'
    navigator.credentials
      .store(new PasswordCredential({ id, password }))
      .catch(() => {})
  }
  hideForm()
  history.replaceState(history.state, '', location.href)
  return true
}
