import { test, expect } from '@playwright/test'
import { Store } from '../server/store.ts'
import { monitors } from '../shared.ts'

test('incident evidence survives the 24-check display window and a restart', async ({}, info) => {
  const path = info.outputPath('test.sqlite')
  const store = new Store(path)
  const monitor = monitors[0]
  try {
    store.record(monitor, 1000, { problem: 'Stale date', ms: 12, image: Buffer.from('sample') })
    for (let i = 1; i <= 25; i++)
      store.record(monitor, 1000 + i, { problem: '', ms: 10, image: null })
  } finally {
    store.db.close()
  }
  const reopened = new Store(path)
  try {
    const state = reopened.snapshot()
    expect(state.runs).toHaveLength(24)
    expect(state.runs.every((run) => run.ok === 1)).toBe(true)
    expect(state.evidence[1]).toBe(1)
    expect(state.events).toHaveLength(2)
  } finally {
    reopened.db.close()
  }
})

test('a failed evidence insert rolls back the entire incident and audit entry', () => {
  const store = new Store(':memory:')
  try {
    store.db.exec(
      "CREATE TRIGGER reject_run BEFORE INSERT ON runs BEGIN SELECT RAISE(ABORT,'storage fault'); END;",
    )
    expect(() =>
      store.record(monitors[0], 1000, { problem: 'Stale', ms: 12, image: null }),
    ).toThrow('storage fault')
    expect(store.snapshot()).toEqual({ runs: [], events: [], incidents: [], evidence: {} })
  } finally {
    store.db.close()
  }
})
