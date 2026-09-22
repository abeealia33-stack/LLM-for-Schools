import { expect, test } from '@playwright/test'
import { addMember, adminClient, createTestSchool, createTestUser, TEST_PREFIX } from '../tests/db/helpers'
import { login } from './login'

const schoolName = () => `${TEST_PREFIX}Landing School ${Date.now()}`

test.afterAll(async () => {
  await adminClient().from('demo_requests').delete().like('school_name', `${TEST_PREFIX}%`)
})

test('a visitor reads the landing page and can reach the login page from it', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toContainText('homework diary')
  await expect(page.getByRole('heading', { name: 'What your school gets' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Why we built it' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'See it with your own classes' })).toBeVisible()

  await page.getByTestId('hero-sign-in').click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByLabel('Email or username')).toBeVisible()
})

test('a school sends a demo request and the super admin sees it', async ({ page }) => {
  const name = schoolName()
  await page.goto('/')

  // The form asks for a way to reply before it will send anything.
  await page.getByLabel('School name', { exact: true }).fill(name)
  await page.getByLabel('Your name').fill('Hina Khan')
  await page.getByRole('button', { name: 'Request a demo' }).click()
  await expect(page.getByTestId('error-email')).toHaveText('Enter an email or a phone number')

  await page.getByLabel('Phone', { exact: true }).fill('0300 1234567')
  await page.getByLabel('City').fill('Lahore')
  await page.getByLabel('Anything we should know').fill('Six hundred students, twenty classes.')
  await page.getByRole('button', { name: 'Request a demo' }).click()

  await expect(page.getByTestId('demo-sent')).toContainText(name)

  const superUser = await createTestUser({ superAdmin: true })
  await login(page, superUser.email, superUser.password)
  await expect(page).toHaveURL(/\/platform$/)

  const row = page.getByTestId('demo-request-row').filter({ hasText: name })
  await expect(row).toContainText('Hina Khan')
  await expect(row).toContainText('0300 1234567')

  await row.getByRole('button', { name: 'Mark contacted' }).click()
  await expect(row).toContainText('Contacted')
})

test('a signed-in member goes to their own home instead of the landing page', async ({ page }) => {
  const school = await createTestSchool()
  const admin = await createTestUser({ fullName: 'Principal' })
  await addMember(school.id, admin.id, 'admin')

  await login(page, admin.email, admin.password)
  await expect(page).toHaveURL(/\/admin$/)

  await page.goto('/')
  await expect(page).toHaveURL(/\/admin$/)
})
