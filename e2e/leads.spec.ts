import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { adminClient, TEST_PREFIX } from '../tests/db/helpers'
import { login, superAdmin } from './login'

const schoolName = () => `${TEST_PREFIX}Pipeline ${randomUUID().slice(0, 6)}`

test.afterAll(async () => {
  await adminClient().from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
})

test('a lead travels from the website to a school', async ({ page }) => {
  const name = schoolName()

  await page.goto('/')
  await page.getByLabel('School name', { exact: true }).fill(name)
  await page.getByLabel('Your name').fill('Hina Khan')
  await page.getByLabel('Phone', { exact: true }).fill('0300 1234567')
  await page.getByLabel('City').fill('Lahore')
  await page.getByLabel('Roughly how many students').fill('600')
  await page.getByRole('button', { name: 'Request a demo' }).click()
  await expect(page.getByTestId('demo-sent')).toContainText(name)

  const boss = superAdmin()
  await login(page, boss.email, boss.password)
  await expect(page.getByTestId('unseen-leads')).toBeVisible()

  await page.getByRole('link', { name: /^Leads/ }).click()
  const card = page.getByTestId('lead-card').filter({ hasText: name })
  await expect(card).toContainText('Hina Khan')
  await expect(card).toContainText('600 students')

  await card.getByRole('link', { name }).click()
  await page.getByPlaceholder('Called, principal wants a demo next week').fill('Called, wants a demo')
  await page.getByRole('button', { name: 'Save note' }).click()
  await expect(page.getByTestId('lead-timeline')).toContainText('Called, wants a demo')

  // Scheduling a demo asks for a date before it will move (SA-12)
  await page.getByLabel('Move to stage').selectOption('demo_scheduled')
  await page.getByLabel('Demo date and time').fill('2026-10-01T10:30')
  await page.getByRole('button', { name: 'Move' }).click()
  await expect(page.getByTestId('lead-timeline')).toContainText('Demo scheduled')

  // Winning it offers to create the school, prefilled (SA-14)
  await page.getByLabel('Move to stage').selectOption('won')
  await page.getByRole('button', { name: 'Move' }).click()
  await page.getByRole('link', { name: 'Create school' }).click()

  await expect(page.getByLabel('School name')).toHaveValue(name)
  await expect(page.getByLabel('City')).toHaveValue('Lahore')
  const slug = `${TEST_PREFIX}${randomUUID().slice(0, 8)}`
  await page.getByLabel('School address (used in usernames)').fill(slug)
  await page.getByLabel('Time zone').selectOption('Asia/Karachi')
  await page.getByRole('button', { name: 'Create school' }).click()
  await expect(page.getByTestId('credentials-card')).toBeVisible()

  await page.getByRole('link', { name: /^Leads/ }).click()
  await page.getByRole('link', { name }).click()
  await expect(page.getByTestId('lead-school-link')).toBeVisible()
})

test('a lost lead needs a reason and can be reopened', async ({ page }) => {
  const name = schoolName()
  await adminClient()
    .from('leads')
    .insert({ school_name: name, contact_name: 'Ali Raza', phone: '0300 7654321' })

  const boss = superAdmin()
  await login(page, boss.email, boss.password)
  await page.goto('/platform/leads?view=table')
  await page.getByRole('link', { name }).click()

  // Scoped to the move card: the timeline also carries a "Lost: price" event, and
  // getByText is case-insensitive, so an unscoped match hits both.
  const moveCard = page.getByRole('heading', { name: 'Move this lead' }).locator('..')

  await page.getByLabel('Move to stage').selectOption('lost')
  await page.getByLabel('Why was it lost?').selectOption('price')
  await page.getByRole('button', { name: 'Move' }).click()
  await expect(moveCard.getByText('Lost: Price', { exact: true })).toBeVisible()

  await page.getByLabel('Move to stage').selectOption('contacted')
  await page.getByRole('button', { name: 'Move' }).click()
  await expect(moveCard.getByText('Lost: Price', { exact: true })).toHaveCount(0)
})

test('the table filters and the export follows them', async ({ page }) => {
  const boss = superAdmin()
  await login(page, boss.email, boss.password)
  await page.goto('/platform/leads?view=table')

  await page.getByLabel('Stage').selectOption('won')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page).toHaveURL(/stage=won/)

  const download = page.waitForEvent('download')
  await page.getByTestId('export-csv').click()
  expect((await download).suggestedFilename()).toMatch(/^classboard-leads-\d{4}-\d{2}-\d{2}\.csv$/)
})
