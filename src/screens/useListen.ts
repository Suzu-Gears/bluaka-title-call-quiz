import { playVoice, voiceStore } from '@/platform/voice'
import { useToast } from '@/ui/Toast'

/** 押された声を鳴らす。鳴らなければ知らせる。 */
export const useListen = () => {
  const showToast = useToast()
  return async (file: string): Promise<void> => {
    await playVoice(file)
    const voice = voiceStore.get()
    if (voice.file === file && voice.status === 'failed') {
      showToast('音声を再生できません', { failed: true })
    }
  }
}
