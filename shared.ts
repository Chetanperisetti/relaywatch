export const monitors = [
  {
    id: 'sales',
    name: 'Sales overview',
    system: 'Reporting',
    check: 'Verify the business date',
    priority: 'P1',
    target: 15,
    fault: 'Stale date',
    team: ['Mira', 'Dev'],
  },
  {
    id: 'stock',
    name: 'Inventory cube',
    system: 'Planning',
    check: 'Check for populated rows',
    priority: 'P2',
    target: 60,
    fault: 'Empty result',
    team: ['Dev', 'Noor'],
  },
  {
    id: 'billing',
    name: 'Billing export',
    system: 'Finance',
    check: 'Validate the CSV download',
    priority: 'P2',
    target: 60,
    fault: 'Export disabled',
    team: ['Mira', 'Noor'],
  },
] as const
export type Monitor = (typeof monitors)[number]
export type Key = Monitor['id']
export type Run = {
  id: number
  monitor: Key
  at: number
  ms: number
  ok: number
  detail: string
  incident: number | null
}
export type Incident = {
  id: number
  monitor: Key
  owner: string
  opened: number
  due: number
  status: 'Open' | 'Acknowledged' | 'Resolved'
  ack: number | null
  closed: number | null
  version: number
  failures: number
}
export type Entry = { incident: number; at: number; message: string }
export type Snapshot = {
  runs: Run[]
  incidents: Incident[]
  events: Entry[]
  evidence: Record<number, number>
  faults: Key[]
  busy: Key[]
  interval: number
}
export function byKey(id: string) {
  return monitors.find((m) => m.id === id)!
}
export function sla(i: Incident, now: number) {
  if (i.ack !== null) return i.ack > i.due ? 'Missed' : 'Met'
  return now > i.due ? 'Breached' : Math.ceil((i.due - now) / 60000) + 'm left'
}
export function tag(id: number) {
  return 'INC-' + String(id).padStart(4, '0')
}
