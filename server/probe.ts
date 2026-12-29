import { chromium, type Browser } from 'playwright'
import { readFile } from 'node:fs/promises'
import type { Monitor } from '../shared.ts'

export class Probes {
  private instance?: Promise<Browser>
  async close() {
    await (await this.instance)?.close()
  }
  async inspect(base: string, m: Monitor, broken: boolean) {
    this.instance ??= chromium
      .launch({ executablePath: process.env.CHROMIUM_PATH })
      .catch((err) => {
        this.instance = undefined
        throw err
      })
    const browser = await this.instance
    if (!browser.isConnected()) {
      this.instance = undefined
      throw Error('Chromium disconnected. Run the check again.')
    }
    const context = await browser.newContext({ viewport: { width: 1060, height: 690 } })
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(5000)
      const start = performance.now()
      const date = new Date().toISOString().slice(0, 10)
      const response = await page.goto(
        base + '/demo/' + m.id + '?fault=' + Number(broken) + '&day=' + date,
      )
      if (response?.status() !== 200) throw Error('Demo report server unavailable')
      await page.getByRole('heading', { name: m.name }).waitFor()
      let problem = ''
      if (m.id === 'sales') {
        const actual = await page.locator('time').innerText()
        if (actual !== date) problem = 'Expected ' + date + ' UTC, received ' + actual
      } else if (m.id === 'stock') {
        if (!(await page.locator('tbody tr').count()))
          problem = 'The report returned zero inventory rows'
      } else {
        const link = page.getByRole('link', { name: 'Export CSV' })
        if (!(await link.isVisible())) problem = 'The CSV export is unavailable'
        else {
          const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
          const csv = await readFile(await download.path(), 'utf8')
          if (csv.trim() !== 'region,units,amount\nSouth,126,25200\nWest,85,17000')
            problem = 'Downloaded values differ from the billing fixture'
        }
      }
      const ms = Math.round(performance.now() - start)
      const image = problem ? await page.screenshot() : null
      return { ms, problem, image }
    } finally {
      await context.close()
    }
  }
}
