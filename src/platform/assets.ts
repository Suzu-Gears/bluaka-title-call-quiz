/** 配っているファイルの URL。 */
export const assetUrl = (path: string): string =>
  `${import.meta.env.BASE_URL}${path}`

export const studentImageUrl = (id: number): string =>
  assetUrl(`image/${id}.webp`)
