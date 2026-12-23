import {
  GetObjectCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { existsSync } from 'node:fs'

export interface StoredObject {
  key: string
  /** 分割せずに置いたものは、中身の MD5 と同じ。 */
  etag: string
  size: number
}

export interface Bucket {
  list(): Promise<StoredObject[]>
  get(key: string): Promise<Uint8Array>
  /** 既にあれば例外。replacing は、上書きしてよい前の中身の MD5。それと違えば例外。 */
  put(
    key: string,
    bytes: Uint8Array,
    contentType: string,
    replacing?: string,
  ): Promise<void>
}

/** 手元ではアクセスキーを .env に置く。既にある環境変数は変わらない。 */
export const loadEnv = (): NodeJS.ProcessEnv => {
  if (existsSync('.env')) {
    process.loadEnvFile()
  }
  return process.env
}

const KEYS = [
  'R2_ENDPOINT',
  'R2_BUCKET_NAME',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
] as const

const TIMEOUT = 30_000

export const openBucket = (env: NodeJS.ProcessEnv): Bucket => {
  const missing = KEYS.filter((key) => !env[key])
  if (missing.length > 0) {
    throw new Error(`R2 の設定がありません: ${missing.join('、')}`)
  }
  const [endpoint, Bucket, accessKeyId, secretAccessKey] = KEYS.map(
    (key) => env[key] ?? '',
  )
  const client = new S3Client({
    endpoint,
    region: 'auto',
    credentials: { accessKeyId, secretAccessKey },
    // 無いと、応答が来ないときにいつまでも待つ
    requestHandler: { requestTimeout: TIMEOUT },
  })

  return {
    async list() {
      const objects: StoredObject[] = []
      const pages = paginateListObjectsV2({ client }, { Bucket })
      for await (const { Contents = [] } of pages) {
        for (const { Key = '', ETag = '', Size = 0 } of Contents) {
          objects.push({ key: Key, etag: ETag.replaceAll('"', ''), size: Size })
        }
      }
      return objects
    },

    async get(key) {
      // SDK がリトライするのはレスポンスのヘッダーが届くまで。ボディが途中で切れたり止まったりしたら、ここでリトライする
      for (let retries = 2; ; retries--) {
        try {
          const { Body } = await client.send(
            new GetObjectCommand({ Bucket, Key: key }),
            { abortSignal: AbortSignal.timeout(TIMEOUT) },
          )
          if (!Body) {
            throw new Error(`R2 の ${key} に中身がありません`)
          }
          return await Body.transformToByteArray()
        } catch (error) {
          if (retries === 0) {
            throw error
          }
        }
      }
    },

    async put(key, bytes, contentType, replacing) {
      await client.send(
        new PutObjectCommand({
          Bucket,
          Key: key,
          Body: bytes,
          ContentType: contentType,
          ...(replacing ? { IfMatch: `"${replacing}"` } : { IfNoneMatch: '*' }),
        }),
      )
    },
  }
}
