import { handleSync, type Database } from '../../../server/sync'

interface Context {
  request: Request
  /** D1 の割り当て。外すと、同期だけが止まる。 */
  env: { DB?: Database }
  params: { action: string }
}

export const onRequest = ({ request, env, params }: Context) =>
  handleSync(request, params.action, env.DB)
