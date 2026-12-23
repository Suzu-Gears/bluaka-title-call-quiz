export function formatImageKey(studentId: number): string {
  if (!Number.isInteger(studentId) || studentId < 0) {
    throw new Error(`Invalid studentId for image key: ${studentId}`)
  }
  return `image/${studentId}.webp`
}

/**
 * 世代まで含めたクリップの名前。挑戦状の URL と data/overrides.json で使う。
 * clipId は全体で一意なので、フォルダ(生徒 Id)は含めない。
 */
export function formatClipRef(clipId: string, generation: number): string {
  return `${clipId}.g${generation}`
}
