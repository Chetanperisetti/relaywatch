import { createServer, type IncomingMessage } from 'node:http'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { monitors, type Key, type Monitor } from '../shared.ts'
import { Problem, Store } from './store.ts'
import { Probes } from './probe.ts'
import { report } from './report.ts'

async function input(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new Problem(415, 'Use JSON')
  let data = ''
  req.setEncoding('utf8')
  for await (const part of req) {
    data += part
    if (data.length > 4096) throw new Problem(413, 'Request too large')
  }
  try {
    const body = JSON.parse(data)
    if (body && typeof body === 'object' && !Array.isArray(body))
      return body as Record<string, unknown>
  } catch {}
  throw new Problem(400, 'Invalid JSON object')
}

export async function start(path: string, port = 0, now = Date.now) {
  const assets = new Map(
    ['index.html', 'app.js', 'app.css'].map((name) => ['/' + name, readFileSync('dist/' + name)]),
  )
  const store = new Store(path)
  const probes = new Probes()
  const faults = new Set<Key>()
  const busy = new Set<Key>()
  let base = ''
  let timer: NodeJS.Timeout | undefined
  async function check(m: Monitor) {
    if (busy.has(m.id)) throw new Problem(409, 'This check is running')
    busy.add(m.id)
    try {
      const result = await probes.inspect(base, m, faults.has(m.id))
      return store.record(m, now(), result)
    } finally {
      busy.delete(m.id)
    }
  }
  async function all() {
    const results = await Promise.allSettled(monitors.filter((m) => !busy.has(m.id)).map(check))
    for (const r of results) if (r.status === 'rejected') console.error(r.reason)
  }
  const server = createServer(async (req, res) => {
    function send(type: string, data: string | Uint8Array, status = 200) {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
      })
      res.end(data)
    }
    const json = (value: unknown, status = 200) =>
      send('application/json', JSON.stringify(value), status)
    try {
      if (
        'http://' + req.headers.host !== base ||
        (req.headers.origin && req.headers.origin !== base)
      )
        throw new Problem(403, 'Local requests only')
      const url = new URL(req.url!, base)
      const p = url.pathname === '/' ? '/index.html' : url.pathname
      if (req.method === 'GET') {
        if (assets.has(p))
          return send(
            p.endsWith('.js')
              ? 'text/javascript'
              : p.endsWith('.css')
                ? 'text/css'
                : 'text/html; charset=utf-8',
            assets.get(p)!,
          )
        if (p === '/api/state')
          return json({
            ...store.snapshot(),
            faults: [...faults],
            busy: [...busy],
            interval: timer ? 60 : 0,
          })
        if (p === '/api/handover') {
          res.setHeader('Content-Disposition', 'attachment; filename="shift-handover.md"')
          return send('text/markdown; charset=utf-8', store.handover(now()))
        }
        const shot = p.match(/^\/api\/evidence\/(\d+)$/)
        if (shot) {
          const image = store.db.prepare('SELECT image FROM runs WHERE id=?').get(shot[1])?.image
          if (image instanceof Uint8Array) return send('image/png', image)
        }
        if (p === '/report.csv')
          return send('text/csv', 'region,units,amount\nSouth,126,25200\nWest,85,17000')
        const m = monitors.find((m) => p === '/demo/' + m.id)
        if (m) {
          const day = url.searchParams.get('day') || ''
          return send(
            'text/html; charset=utf-8',
            report(
              m,
              url.searchParams.get('fault') === '1',
              /^\d{4}-\d\d-\d\d$/.test(day) ? day : new Date().toISOString().slice(0, 10),
            ),
          )
        }
      } else if (req.method === 'POST') {
        const body = await input(req)
        if (p === '/api/schedule') {
          if (typeof body.enabled !== 'boolean') throw new Problem(422, 'Expected enabled flag')
          clearInterval(timer)
          timer = body.enabled ? setInterval(all, 60000) : undefined
          return json({ interval: timer ? 60 : 0 })
        }
        const m = monitors.find((m) => p === '/api/check/' + m.id)
        if (m) {
          if (busy.has(m.id)) throw new Problem(409, 'This check is running')
          if (body.fault !== undefined) {
            if (typeof body.fault !== 'boolean') throw new Problem(422, 'Expected fault flag')
            if (body.fault) faults.add(m.id)
            else faults.delete(m.id)
          }
          return json(await check(m))
        }
        const ticket = p.match(/^\/api\/incidents\/(\d+)$/)
        if (ticket) return json(store.change(Number(ticket[1]), body, now()))
      }
      throw new Problem(404, 'Unknown resource')
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, e.status)
      console.error(e)
      return json(
        { error: 'Operation failed. Check the server log and Chromium installation.' },
        500,
      )
    }
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error('Cannot start HTTP server')
  base = 'http://127.0.0.1:' + addr.port
  return {
    base,
    async demo() {
      if (!store.snapshot().runs.length) faults.add('sales')
      await all()
    },
    async close() {
      clearInterval(timer)
      await probes.close()
      await new Promise<void>((resolve) => {
        server.close(() => resolve())
        // Chromium may preconnect and never send an HTTP request on the spare socket.
        server.closeAllConnections()
      })
      store.db.close()
    },
  }
}
