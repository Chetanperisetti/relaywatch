import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test'
import { start } from '../server/app.ts'
import type { Snapshot, Key } from '../shared.ts'

class ConsolePage {
  page: Page
  constructor(page: Page) {
    this.page = page
  }
  monitor(name: string) {
    return this.page.getByRole('article', { name })
  }
  button(name: string) {
    return this.page.getByRole('button', { name, exact: true })
  }
  async ticket() {
    await this.button('INC-0001').click()
  }
}
type Lab = {
  url: string
  api: APIRequestContext
  advance: (ms: number) => void
  state: () => Promise<Snapshot>
  check: (
    id: Key,
    fault?: boolean,
  ) => Promise<{ run: number; incident: number | null; ok: boolean }>
}
export const test = base.extend<{ lab: Lab; consolePage: ConsolePage }>({
  lab: async ({ playwright }, use) => {
    let now = Date.now()
    const app = await start(':memory:', 0, () => now)
    const api = await playwright.request.newContext({ baseURL: app.base })
    try {
      await use({
        url: app.base,
        api,
        advance: (ms) => {
          now += ms
        },
        state: async () => (await api.get('/api/state')).json(),
        check: async (id, fault) => {
          const response = await api.post('/api/check/' + id, { data: { fault } })
          await expect(response).toBeOK()
          return response.json()
        },
      })
    } finally {
      await api.dispose()
      await app.close()
    }
  },
  consolePage: async ({ page, lab }, use) => {
    await page.goto(lab.url)
    await use(new ConsolePage(page))
  },
})
export { expect }
