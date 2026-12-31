import { latestClips, type Clip } from '@/core/catalog'
import { sample } from '@/core/random'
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

/** 渡した声の、どれか 1 つを鳴らす。前の声は、それだけを渡したときに鳴る。 */
export const useHear = () => {
  const listen = useListen()
  return (clips: readonly Clip[]): void => {
    const clip = sample(latestClips(clips), Math.random)
    if (clip) {
      void listen(clip.file)
    }
  }
}
