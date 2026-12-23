/**
 * 生徒の名前を、折り返してよい所で分ける。
 *
 * 「カリン（バニーガール）」は「（」の前、「シロコ＊テラー」は「＊」の後ろ。
 * それ以外の所で折ると読みにくいので、ここ以外では分けない。
 */
export const splitStudentName = (name: string): string[] => {
  const paren = name.indexOf('（')
  const at = paren > 0 ? paren : name.indexOf('＊') + 1
  return at > 0 && at < name.length
    ? [name.slice(0, at), name.slice(at)]
    : [name]
}

/** 衣装を除いた名前。「シロコ（水着）」も「シロコ＊テラー」もシロコ。 */
export const characterOf = (name: string): string => name.split(/[（＊]/, 1)[0]

/**
 * 分けた中で一番長い部分の字数。始めの「（」は、字の左半分が空いていて
 * 詰めて描けるので数えない。
 */
export const longestNamePart = (name: string): number =>
  Math.max(
    ...splitStudentName(name).map((part) =>
      part.startsWith('（') ? part.length - 1 : part.length,
    ),
  )
