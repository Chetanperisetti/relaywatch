import { test, expect } from './fixtures.ts'
import { monitors } from '../shared.ts'

for (const m of monitors) {
  test(m.name + ' detects a semantic error on HTTP 200 and stores a PNG', async ({ lab }) => {
    expect((await lab.api.get('/demo/' + m.id + '?fault=1')).status()).toBe(200)
    const failure = await lab.check(m.id, true)
    expect(failure).toMatchObject({ ok: false, incident: 1 })
    const shot = await lab.api.get('/api/evidence/' + failure.run)
    expect(shot.headers()['content-type']).toBe('image/png')
    expect((await shot.body()).subarray(1, 4).toString()).toBe('PNG')
    const recovery = await lab.check(m.id, false)
    expect(recovery).toMatchObject({ ok: true, incident: 1 })
    expect((await lab.state()).incidents[0].status).toBe('Open')
  })
}
test('@smoke deduplicates failures without restarting the SLA', async ({ lab }) => {
  await lab.check('sales', true)
  const original = (await lab.state()).incidents[0]
  lab.advance(16 * 60000)
  await lab.check('sales')
  const { incidents } = await lab.state()
  expect(incidents).toEqual([{ ...original, version: 2, failures: 2 }])
  expect(await (await lab.api.get('/api/handover')).text()).toContain('Breached')
})
test('only one writer can commit a given version', async ({ lab }) => {
  await lab.check('sales', true)
  const updates = await Promise.all(
    ['ack', 'transfer'].map((action) =>
      lab.api.post('/api/incidents/1', { data: { action, owner: 'Dev', version: 1 } }),
    ),
  )
  expect(updates.map((x) => x.status()).sort()).toEqual([200, 409])
  const state = await lab.state()
  expect(state.incidents[0].version).toBe(2)
  expect(state.events).toHaveLength(2)
})
test('routing considers both skill and active workload', async ({ lab }) => {
  await lab.check('sales', true)
  await lab.check('billing', true)
  expect((await lab.state()).incidents.map((i) => i.owner)).toEqual(['Mira', 'Noor'])
  expect(
    (
      await lab.api.post('/api/incidents/1', {
        data: { action: 'transfer', version: 1, owner: 'Noor' },
      })
    ).status(),
  ).toBe(422)
})
test('resolution gates, relapse, and a distinct incident after closure', async ({ lab }) => {
  const change = async (action: string, version: number, note = 'Rebuilt the report') =>
    (await lab.api.post('/api/incidents/1', { data: { action, version, note } })).status()
  await lab.check('stock', true)
  expect(await change('resolve', 1)).toBe(409)
  expect(await change('ack', 1)).toBe(200)
  expect(await change('resolve', 2)).toBe(409)
  await lab.check('stock', false)
  expect(await change('resolve', 3, '   ')).toBe(422)
  await lab.check('stock', true)
  expect(await change('resolve', 3)).toBe(409)
  await lab.check('stock', false)
  expect(await change('resolve', 5)).toBe(200)
  expect(await change('ack', 6)).toBe(409)
  expect((await lab.check('stock', true)).incident).toBe(2)
  expect((await lab.state()).incidents).toHaveLength(2)
})
test('acknowledgement at exactly the due time meets SLA', async ({ lab }) => {
  await lab.check('sales', true)
  lab.advance(15 * 60000)
  await lab.api.post('/api/incidents/1', { data: { action: 'ack', version: 1 } })
  lab.advance(60000)
  expect(await (await lab.api.get('/api/handover')).text()).toContain('SLA Met')
})
test('invalid inputs produce no incident', async ({ lab }) => {
  expect((await lab.api.post('/api/check/sales', { data: { fault: 'false' } })).status()).toBe(422)
  expect((await lab.api.post('/api/check/unknown', { data: {} })).status()).toBe(404)
  expect((await lab.api.post('/api/schedule', { data: 'invalid' })).status()).toBe(415)
  expect((await lab.state()).runs).toEqual([])
})
