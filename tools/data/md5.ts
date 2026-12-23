import { createHash } from 'node:crypto'

/** R2 と SchaleDB の音声の ETag は、中身の MD5 になっている。 */
export const md5 = (data: Uint8Array | string): string =>
  createHash('md5').update(data).digest('hex')
