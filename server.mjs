import { main } from './backend/server.mjs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export * from './backend/server.mjs'

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main()
}
