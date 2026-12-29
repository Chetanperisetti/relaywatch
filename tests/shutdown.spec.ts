import { test, expect } from '@playwright/test'
import { once } from 'node:events'
import { createConnection } from 'node:net'
import { start } from '../server/app.ts'

test('shutdown closes a browser preconnection before any request is sent', async () => {
  const app = await start(':memory:')
  const socket = createConnection(Number(new URL(app.base).port), '127.0.0.1')
  try {
    await once(socket, 'connect')
    const closed = once(socket, 'close')
    await app.close()
    await closed
    expect(socket.destroyed).toBe(true)
  } finally {
    socket.destroy()
  }
})
