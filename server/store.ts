import { DatabaseSync } from 'node:sqlite'
import { byKey, tag, sla, type Incident, type Entry, type Monitor, type Run } from '../shared.ts'

export class Problem extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export class Store {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS incidents(
 id INTEGER PRIMARY KEY,monitor TEXT NOT NULL,owner TEXT NOT NULL,opened INTEGER,due INTEGER,
 status TEXT DEFAULT 'Open',ack INTEGER,closed INTEGER,version INTEGER DEFAULT 1,failures INTEGER DEFAULT 1);
 CREATE UNIQUE INDEX IF NOT EXISTS active ON incidents(monitor) WHERE closed IS NULL;
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,incident INTEGER REFERENCES incidents(id),at INTEGER,message TEXT);
 CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY,monitor TEXT,at INTEGER,ms INTEGER,ok INTEGER,detail TEXT,incident INTEGER REFERENCES incidents(id),image BLOB);
 CREATE INDEX IF NOT EXISTS latest ON runs(monitor,id DESC);
 `)
  }
  private atomic<T>(write: () => T) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = write()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
  private log(id: number, at: number, message: string) {
    this.db.prepare('INSERT INTO events(incident,at,message) VALUES (?,?,?)').run(id, at, message)
  }
  private allocate(m: Monitor) {
    const load = (name: string) =>
      Number(
        this.db
          .prepare('SELECT COUNT(*) AS n FROM incidents WHERE owner=? AND closed IS NULL')
          .get(name)?.n,
      )
    return [...m.team].sort((a, b) => load(a) - load(b))[0]
  }
  record(m: Monitor, at: number, result: { problem: string; ms: number; image: Buffer | null }) {
    return this.atomic(() => {
      const active = this.db
        .prepare('SELECT * FROM incidents WHERE monitor=? AND closed IS NULL')
        .get(m.id) as Incident | undefined
      let id = active?.id ?? null
      const previous = this.db
        .prepare('SELECT ok FROM runs WHERE monitor=? ORDER BY id DESC LIMIT 1')
        .get(m.id)
      if (result.problem) {
        if (!active) {
          const owner = this.allocate(m)
          id = Number(
            this.db
              .prepare('INSERT INTO incidents(monitor,owner,opened,due) VALUES(?,?,?,?)')
              .run(m.id, owner, at, at + m.target * 60000).lastInsertRowid,
          )
          this.log(id, at, 'Opened and routed to ' + owner + ' · ' + result.problem)
        } else {
          this.db
            .prepare('UPDATE incidents SET failures=failures+1,version=version+1 WHERE id=?')
            .run(active.id)
          this.log(active.id, at, 'Repeat failure · ' + result.problem)
        }
      } else if (active && previous?.ok === 0) {
        this.db.prepare('UPDATE incidents SET version=version+1 WHERE id=?').run(active.id)
        this.log(active.id, at, 'Recovery confirmed by the browser')
      }
      const run = this.db
        .prepare('INSERT INTO runs(monitor,at,ms,ok,detail,incident,image) VALUES(?,?,?,?,?,?,?)')
        .run(
          m.id,
          at,
          result.ms,
          Number(!result.problem),
          result.problem || 'Check passed',
          id,
          result.image,
        )
      return { run: Number(run.lastInsertRowid), incident: id, ok: !result.problem }
    })
  }
  change(id: number, body: Record<string, unknown>, now: number) {
    return this.atomic(() => {
      const i = this.db.prepare('SELECT * FROM incidents WHERE id=?').get(id) as
        Incident | undefined
      if (!i) throw new Problem(404, 'Unknown incident')
      if (body.version !== i.version)
        throw new Problem(409, 'Ticket changed. Review the refreshed timeline and try again.')
      if (i.closed !== null) throw new Problem(409, 'This incident is already resolved')
      let message: string
      switch (body.action) {
        case 'ack':
          if (i.ack !== null) throw new Problem(409, 'Already acknowledged')
          i.ack = now
          i.status = 'Acknowledged'
          message = 'Acknowledged by ' + i.owner
          break
        case 'transfer':
          if (
            typeof body.owner !== 'string' ||
            !byKey(i.monitor).team.some((name) => name === body.owner) ||
            body.owner === i.owner
          )
            throw new Problem(422, 'Select another eligible engineer')
          message = 'Transferred from ' + i.owner + ' to ' + body.owner
          i.owner = body.owner
          break
        case 'resolve': {
          if (i.ack === null) throw new Problem(409, 'Acknowledge before resolving')
          const latest = this.db
            .prepare('SELECT ok FROM runs WHERE monitor=? ORDER BY id DESC LIMIT 1')
            .get(i.monitor)
          if (!latest?.ok) throw new Problem(409, 'Run a passing check before resolving')
          const note = typeof body.note === 'string' ? body.note.trim() : ''
          if (note.length < 8 || note.length > 500)
            throw new Problem(422, 'Enter a resolution of 8–500 characters')
          i.status = 'Resolved'
          i.closed = now
          message = 'Resolved by ' + i.owner + ' · ' + note
          break
        }
        default:
          throw new Problem(422, 'Unknown action')
      }
      this.db
        .prepare(
          'UPDATE incidents SET owner=?,status=?,ack=?,closed=?,version=version+1 WHERE id=?',
        )
        .run(i.owner, i.status, i.ack, i.closed, id)
      this.log(id, now, message)
      return { version: i.version + 1 }
    })
  }
  snapshot() {
    const incidents = this.db
      .prepare('SELECT * FROM incidents ORDER BY closed IS NULL DESC,due ASC,id DESC')
      .all() as Incident[]
    const events = this.db
      .prepare('SELECT incident,at,message FROM events ORDER BY id DESC')
      .all() as Entry[]
    const runs = this.db
      .prepare(
        `SELECT id,monitor,at,ms,ok,detail,incident FROM
  (SELECT id,monitor,at,ms,ok,detail,incident,row_number() OVER (PARTITION BY monitor ORDER BY id DESC) AS n FROM runs)
  WHERE n<=24 ORDER BY id DESC`,
      )
      .all() as Run[]
    const evidence = Object.fromEntries(
      this.db
        .prepare('SELECT incident,MAX(id) AS shot FROM runs WHERE ok=0 GROUP BY incident')
        .all()
        .map((row) => [row.incident, row.shot]),
    )
    return { incidents, events, runs, evidence }
  }
  handover(now: number) {
    const { incidents, events, runs } = this.snapshot()
    const lines = ['# RelayWatch shift handover', new Date(now).toISOString(), '']
    for (const i of incidents.filter((i) => !i.closed)) {
      const m = byKey(i.monitor)
      lines.push(
        '## ' + tag(i.id) + ' · ' + m.name + ' (' + m.priority + ')',
        i.status + ' | ' + i.owner + ' | Acknowledgement SLA ' + sla(i, now),
        'Due ' + new Date(i.due).toISOString() + ' | ' + i.failures + ' failures',
        'Latest probe · ' + runs.find((r) => r.monitor === i.monitor)?.detail,
        'Last update · ' + events.find((e) => e.incident === i.id)?.message,
        '',
      )
    }
    if (lines.length === 3) lines.push('No active incidents.')
    return lines.join('\n')
  }
}
