import { mkdirSync } from 'node:fs'
import { start } from './app.ts'
mkdirSync('data', { recursive: true })
const app = await start('data/relaywatch.db', Number(process.env.PORT ?? 4173))
console.log('RelayWatch is running at ' + app.base)
await app.demo()
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void app.close()
  })
