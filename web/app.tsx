import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  PanelsTopLeft,
  Radio,
  Inbox,
  History,
  Download,
  Play,
  ChevronRight,
  Box,
  ChartNoAxesCombined,
  FileSpreadsheet,
  Clock3,
  ArrowUpRight,
  Check,
  TriangleAlert,
  X,
  RotateCcw,
  ShieldCheck,
  FlaskConical,
  LoaderCircle,
  PanelLeft,
} from 'lucide-react'
import { monitors, byKey, sla, tag, type Snapshot, type Incident, type Key } from '../shared.ts'
import './app.css'

const nav = [
  ['Overview', PanelsTopLeft],
  ['Incidents', Inbox],
  ['Check history', History],
] as const
const symbols = { sales: ChartNoAxesCombined, stock: Box, billing: FileSpreadsheet }
const stamp = (t: number) =>
  new Date(t).toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
const recent = (t: number) => {
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000))
  return s < 60
    ? 'Just now'
    : s < 3600
      ? Math.floor(s / 60) + 'm ago'
      : s < 86400
        ? Math.floor(s / 3600) + 'h ago'
        : stamp(t)
}
function App() {
  const [state, set] = useState<Snapshot>()
  const [view, go] = useState('Overview')
  const [filter, choose] = useState('Active')
  const [selected, select] = useState<number>()
  const [error, warn] = useState('')
  const [pending, wait] = useState<Key[]>([])
  const [note, write] = useState('')
  const [mutating, saving] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef(0)
  async function refresh() {
    const seq = ++request.current
    try {
      const r = await fetch('/api/state')
      if (!r.ok) throw Error('Dashboard request failed')
      const data = await r.json()
      if (seq === request.current) set(data)
    } catch {
      warn('Cannot reach RelayWatch. Check the server and reload.')
    }
  }
  useEffect(() => {
    void refresh()
    const t = setInterval(refresh, 3000)
    return () => clearInterval(t)
  }, [])
  const current = state?.incidents.find((i) => i.id === selected)
  useEffect(() => {
    if (selected) dialog.current?.showModal()
    else dialog.current?.close()
    write('')
  }, [selected])
  if (!state) return <main>{error || 'Connecting to local monitors…'}</main>
  const active = state.incidents.filter((i) => !i.closed)
  const issues = state.incidents.filter(
    (i) => filter === 'All' || (filter === 'Active' ? !i.closed : !!i.closed),
  )
  const latest = (id: Key) => state.runs.find((r) => r.monitor === id)
  const healthy = monitors.filter((m) => latest(m.id)?.ok).length
  const waiting = active.filter((i) => !i.ack).length
  const busy = (id: Key) => pending.includes(id) || state.busy.includes(id)
  async function post(url: string, body: object) {
    const r = await fetch('/api/' + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const response = await r.json()
    if (!r.ok) throw Error(response.error)
  }
  async function run(ids: Key[], fault?: boolean) {
    warn('')
    wait((list) => [...list, ...ids])
    try {
      const results = await Promise.allSettled(ids.map((id) => post('check/' + id, { fault })))
      for (const r of results) if (r.status === 'rejected') warn(r.reason.message)
      await refresh()
    } finally {
      wait((list) => list.filter((x) => !ids.includes(x)))
    }
  }
  async function update(path: string, body: object) {
    warn('')
    saving(true)
    try {
      await post(path, body)
      write('')
    } catch (e) {
      warn((e as Error).message)
    } finally {
      await refresh()
      saving(false)
    }
  }
  const change = (i: Incident, action: string, owner?: string) =>
    update('incidents/' + i.id, { action, owner, version: i.version, note })
  function open(id: number) {
    warn('')
    select(id)
  }
  const evidence = selected && state.evidence[selected]
  const alert = error && (
    <p className="error" role="alert">
      {error}
      <button aria-label="Dismiss" onClick={() => warn('')}>
        <X />
      </button>
    </p>
  )
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <b>
            <Activity size={23} />
          </b>
          RelayWatch
        </div>
        <small>WORKSPACE</small>
        <nav>
          {nav.map(([name, Icon]) => (
            <button key={name} className={view === name ? 'selected' : ''} onClick={() => go(name)}>
              <Icon />
              {name}
              {name === 'Incidents' && <em>{active.length}</em>}
            </button>
          ))}
        </nav>
        <section className="sandbox">
          <FlaskConical />
          <strong>Local lab</strong>
          <p>Simulate failures safely with sample reports.</p>
        </section>
        <div className="profile">
          <span>OP</span>
          <div>
            On-call operator<div>Demo workspace</div>
          </div>
        </div>
      </aside>
      <div className="content">
        <header>
          <PanelLeft />
          <span>Operations</span>
          <ChevronRight />
          {view}
          <div className="space" />
          <button
            className="auto"
            aria-pressed={!!state.interval}
            onClick={() => update('schedule', { enabled: !state.interval })}
          >
            <i />
            Auto-check · {state.interval ? '60s' : 'Off'}
          </button>
          <a className="outline" href="/api/handover" download>
            <Download />
            Handover
          </a>
        </header>
        <main>
          <div className="title">
            <div>
              <h1>{view === 'Overview' ? 'Service overview' : view}</h1>
              <p>
                {view === 'Overview'
                  ? 'Browser checks and incident response for analytics services.'
                  : view === 'Incidents'
                    ? 'Track ownership, response deadlines and recovery evidence.'
                    : 'The last 24 checks per monitor, newest first.'}
              </p>
            </div>
            <button
              className="primary"
              disabled={monitors.some((m) => busy(m.id))}
              onClick={() => run(monitors.map((m) => m.id))}
            >
              <Play />
              Run all checks
            </button>
          </div>
          {!selected && alert}
          {view === 'Overview' && (
            <>
              <div className="metrics">
                {(
                  [
                    ['Healthy monitors', healthy + ' / 3', Radio, 'mint'],
                    ['Active incidents', active.length, TriangleAlert, 'coral'],
                    ['Awaiting response', waiting, Clock3, 'gold'],
                    [
                      'SLA breaches',
                      active.filter((i) => sla(i, Date.now()) === 'Breached').length,
                      ShieldCheck,
                      'violet',
                    ],
                  ] as const
                ).map(([label, value, Icon, style]) => (
                  <section key={label}>
                    <b className={style}>
                      <Icon />
                    </b>
                    <div>
                      <p>{label}</p>
                      <strong>{value}</strong>
                    </div>
                  </section>
                ))}
              </div>
              <div className="section">
                <h2>Monitors</h2>
                <span className="legend">
                  Last 24 checks <i />
                  Pass <i className="red" />
                  Fail
                </span>
              </div>
              <div className="cards">
                {monitors.map((m) => {
                  const list = state.runs.filter((r) => r.monitor === m.id).reverse()
                  const last = latest(m.id),
                    fault = state.faults.includes(m.id),
                    Icon = symbols[m.id]
                  return (
                    <article key={m.id} aria-label={m.name}>
                      <div className="row">
                        <b className={'symbol ' + m.id}>
                          <Icon />
                        </b>
                        <div>
                          <h3>{m.name}</h3>
                          <a
                            target="_blank"
                            rel="noreferrer"
                            href={'/demo/' + m.id + '?fault=' + Number(fault)}
                          >
                            {m.system}
                            <ArrowUpRight size={13} />
                          </a>
                        </div>
                        <span
                          className={
                            'badge ' + (busy(m.id) || !last ? 'neutral' : last.ok ? 'good' : 'bad')
                          }
                        >
                          <i />
                          {busy(m.id)
                            ? 'Running'
                            : !last
                              ? 'Idle'
                              : last.ok
                                ? 'Passing'
                                : 'Failing'}
                        </span>
                      </div>
                      <p>{m.check}</p>
                      <div className="bars" aria-label="Check outcomes">
                        {Array.from({ length: 24 - list.length }, (_, n) => (
                          <span key={-n - 1} />
                        ))}
                        {list.map((r) => (
                          <span
                            key={r.id}
                            className={r.ok ? 'pass' : 'fail'}
                            title={stamp(r.at) + ' · ' + r.detail}
                          />
                        ))}
                      </div>
                      <div className="row sub">
                        <span>{last ? recent(last.at) : 'No checks yet'}</span>
                        <span>{last ? last.ms + ' ms' : '—'}</span>
                      </div>
                      <div className="actions">
                        <button
                          className={fault ? 'restore' : ''}
                          disabled={busy(m.id)}
                          title={fault ? 'Restore and run check' : m.fault}
                          onClick={() => run([m.id], !fault)}
                        >
                          {fault ? <RotateCcw /> : <FlaskConical />}
                          {fault ? 'Restore & verify' : 'Simulate failure'}
                        </button>
                        <button
                          className="outline"
                          disabled={busy(m.id)}
                          onClick={() => run([m.id])}
                        >
                          {busy(m.id) ? <LoaderCircle /> : <Play />}Run
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          )}
          {view !== 'Check history' ? (
            <>
              <div className="section">
                <h2>Incident queue</h2>
                <div className="tabs">
                  {['Active', 'Resolved', 'All'].map((f) => (
                    <button key={f} aria-pressed={filter === f} onClick={() => choose(f)}>
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              <div className="table">
                <table>
                  <thead>
                    <tr>
                      {['Incident', 'Priority', 'Status', 'Owner', 'Ack SLA', 'Failures', ''].map(
                        (x) => (
                          <th key={x}>{x}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {issues.map((i) => (
                      <tr key={i.id} onClick={() => open(i.id)}>
                        <td>
                          <button className="ticket">{tag(i.id)}</button>
                          {byKey(i.monitor).name}
                        </td>
                        <td>
                          <span className={'priority ' + byKey(i.monitor).priority}>
                            {byKey(i.monitor).priority}
                          </span>
                        </td>
                        <td>
                          <span className={'status ' + i.status}>
                            <i />
                            {i.status}
                          </span>
                        </td>
                        <td>
                          <span className="avatar">{i.owner[0]}</span>
                          {i.owner}
                        </td>
                        <td>{sla(i, Date.now())}</td>
                        <td>{i.failures}</td>
                        <td>
                          <ChevronRight />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!issues.length && (
                  <p className="empty">
                    No {filter === 'All' ? '' : filter.toLowerCase()} incidents
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="table">
              <table>
                <thead>
                  <tr>
                    <th>Checked</th>
                    <th>Monitor</th>
                    <th>Duration</th>
                    <th>Result</th>
                    <th>Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {state.runs.map((r) => (
                    <tr key={r.id}>
                      <td>{stamp(r.at)}</td>
                      <td>{byKey(r.monitor).name}</td>
                      <td>{r.ms} ms</td>
                      <td>{r.detail}</td>
                      <td>
                        {!r.ok && (
                          <a target="_blank" rel="noreferrer" href={'/api/evidence/' + r.id}>
                            Screenshot
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!state.runs.length && <p className="empty">Run a check to see results</p>}
            </div>
          )}
        </main>
      </div>
      <dialog
        ref={dialog}
        aria-label="Incident details"
        onClose={() => {
          select(undefined)
          warn('')
        }}
      >
        {current && (
          <>
            <div className="row">
              <strong>
                {tag(current.id)} · {current.status}
              </strong>
              <button onClick={() => dialog.current?.close()} aria-label="Close">
                <X />
              </button>
            </div>
            <h2>{byKey(current.monitor).name}</h2>
            <p>
              Assigned to {current.owner} · SLA {sla(current, Date.now())} · {current.failures}{' '}
              failures
            </p>
            {alert}
            {!current.closed && (
              <section className="tools">
                {!current.ack && (
                  <button
                    className="primary"
                    disabled={mutating}
                    onClick={() => change(current, 'ack')}
                  >
                    <Check />
                    Acknowledge
                  </button>
                )}
                {byKey(current.monitor)
                  .team.filter((n) => n !== current.owner)
                  .map((n) => (
                    <button
                      key={n}
                      className="outline"
                      disabled={mutating}
                      onClick={() => change(current, 'transfer', n)}
                    >
                      Transfer to {n}
                    </button>
                  ))}
                {current.ack &&
                  (!latest(current.monitor)?.ok ? (
                    <p>Restore the report and run a passing check before resolving.</p>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        void change(current, 'resolve')
                      }}
                    >
                      <textarea
                        placeholder="What fixed the report?"
                        aria-label="Resolution note"
                        minLength={8}
                        maxLength={500}
                        required
                        value={note}
                        onChange={(e) => write(e.target.value)}
                      />
                      <button className="primary" disabled={mutating || note.trim().length < 8}>
                        Resolve incident
                      </button>
                    </form>
                  ))}
              </section>
            )}
            <h3>Activity timeline</h3>
            {state.events
              .filter((e) => e.incident === current.id)
              .map((e, index) => (
                <div className="event" key={index}>
                  <p>{stamp(e.at)}</p>
                  {e.message}
                </div>
              ))}
            {evidence && (
              <a
                className="proof"
                href={'/api/evidence/' + evidence}
                target="_blank"
                rel="noreferrer"
              >
                Failure screenshot ↗<img src={'/api/evidence/' + evidence} alt="Failed report" />
              </a>
            )}
          </>
        )}
      </dialog>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
