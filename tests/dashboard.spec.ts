import { test, expect } from './fixtures.ts'
import { readFile } from 'node:fs/promises'

test('@smoke operator investigates a failure and verifies the fix', async ({
  consolePage: ui,
  page,
  lab,
}) => {
  const card = ui.monitor('Sales overview')
  await card.getByText('Simulate failure').click()
  await ui.ticket()
  await expect(page.getByRole('img', { name: 'Failed report' })).toBeVisible()
  await ui.button('Acknowledge').click()
  await expect(page.getByText(/Restore the report/)).toBeVisible()
  await ui.button('Close').click()
  await card.getByText('Restore & verify').click()
  await expect(card.getByText('Passing')).toBeVisible()
  await ui.ticket()
  await page.getByLabel('Resolution note').fill('Corrected business date and verified the report')
  await ui.button('Resolve incident').click()
  await expect(page.getByText(/Resolved by Mira/)).toBeVisible()
  await ui.button('Close').click()
  await ui.button('Resolved').click()
  await expect(ui.button('INC-0001')).toBeVisible()
  expect((await lab.state()).incidents[0].status).toBe('Resolved')
})
test('handover download reflects reassignment', async ({ consolePage: ui, page }) => {
  await ui.monitor('Inventory cube').getByText('Simulate failure').click()
  await ui.ticket()
  await ui.button('Transfer to Noor').click()
  await expect(page.getByText(/Transferred from Dev to Noor/)).toBeVisible()
  await ui.button('Close').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Handover' }).click(),
  ])
  expect(await readFile(await file.path(), 'utf8')).toContain('Open | Noor')
})
test('all three checks pass and appear in history', async ({ consolePage: ui, page }) => {
  await ui.button('Run all checks').click()
  await expect(page.getByText('Passing', { exact: true })).toHaveCount(3)
  await ui.button('Check history').click()
  await expect(page.getByRole('cell', { name: 'Check passed' })).toHaveCount(3)
})
test('operator can enable and stop the timer', async ({ consolePage: ui }) => {
  await ui.button('Auto-check · Off').click()
  await ui.button('Auto-check · 60s').click()
  await expect(ui.button('Auto-check · Off')).toBeVisible()
})
