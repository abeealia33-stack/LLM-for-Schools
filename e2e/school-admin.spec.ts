import { expect, test, type Page } from '@playwright/test'
import { addMember, createTestSchool, createTestUser } from '../tests/db/helpers'
import { login } from './login'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

async function schoolAdminSession(page: Page) {
  const school = await createTestSchool()
  const admin = await createTestUser({ fullName: 'Principal' })
  await addMember(school.id, admin.id, 'admin')
  await login(page, admin.email, admin.password)
  await expect(page).toHaveURL(/\/admin$/)
  return school
}

async function inviteTeacher(page: Page, name: string) {
  await page.getByRole('link', { name: 'Teachers' }).click()
  await page.getByLabel('Teacher name').fill(name)
  await page.getByRole('button', { name: 'Invite teacher' }).click()
  // Wait for this teacher's card, not a card left over from a previous invite
  await expect(page.getByTestId('credentials-card')).toContainText(`Login details for ${name}`)
  return {
    login: await page.getByTestId('credentials-login').innerText(),
    password: await page.getByTestId('credentials-password').innerText(),
  }
}

async function firstLogin(page: Page, loginId: string, temporaryPassword: string) {
  await login(page, loginId, temporaryPassword)
  await expect(page).toHaveURL(/\/change-password$/)
  await page.getByLabel('Current (temporary) password').fill(temporaryPassword)
  await page.getByLabel('New password').fill('TeacherPass123')
  await page.getByLabel('Type it again').fill('TeacherPass123')
  await page.getByRole('button', { name: 'Save password' }).click()
}

test('admin sees the branded dashboard, invites a teacher who can then log in', async ({ page, browser }) => {
  const school = await schoolAdminSession(page)
  await expect(page.getByTestId('school-name')).toHaveText(`School ${school.slug}`)
  await expect(page.getByTestId('tile-teachers')).toContainText('0')

  const teacher = await inviteTeacher(page, 'Hina Khan')
  expect(teacher.login).toBe(`hina.khan@${school.slug}`)

  const row = page.getByTestId('teacher-row').filter({ hasText: 'Hina Khan' })
  await row.getByRole('switch', { name: 'Can create classes' }).click()
  await expect(row.getByRole('switch', { name: 'Can create classes' })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByTestId('tile-teachers')).toContainText('1')
  await expect(page.getByTestId('tile-creators')).toContainText('1')

  const teacherContext = await browser.newContext()
  const teacherPage = await teacherContext.newPage()
  await firstLogin(teacherPage, teacher.login, teacher.password)
  await expect(teacherPage).toHaveURL(/\/teacher$/)
  await teacherContext.close()
})

test('removing a teacher blocks them; resetting a password forces a change on their next request', async ({ page, browser }) => {
  await schoolAdminSession(page)
  const removed = await inviteTeacher(page, 'Removed Teacher')
  const resetOne = await inviteTeacher(page, 'Reset Teacher')

  const removedContext = await browser.newContext()
  const removedPage = await removedContext.newPage()
  await firstLogin(removedPage, removed.login, removed.password)
  await expect(removedPage).toHaveURL(/\/teacher$/)

  const resetContext = await browser.newContext()
  const resetPage = await resetContext.newPage()
  await firstLogin(resetPage, resetOne.login, resetOne.password)
  await expect(resetPage).toHaveURL(/\/teacher$/)

  page.once('dialog', (d) => d.accept())
  await page.getByTestId('teacher-row').filter({ hasText: 'Removed Teacher' }).getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByTestId('teacher-row').filter({ hasText: 'Removed Teacher' })).toHaveCount(0)
  await removedPage.reload()
  await expect(removedPage).toHaveURL(/\/login\?error=no-access$/)

  page.once('dialog', (d) => d.accept())
  const resetRow = page.getByTestId('teacher-row').filter({ hasText: 'Reset Teacher' })
  await resetRow.getByRole('button', { name: 'Reset password' }).click()
  await expect(resetRow.getByTestId('credentials-card')).toBeVisible()
  await resetPage.reload()
  // Revoked session: with asymmetric JWT keys the still-valid access token reaches the forced password change;
  // with symmetric keys getClaims() verifies against Auth and the user is sent to /login. Both mean no access.
  await expect(resetPage).toHaveURL(/\/(change-password|login)$/)
  await expect(resetPage).not.toHaveURL(/\/teacher$/)

  await removedContext.close()
  await resetContext.close()
})

test('admin updates school settings and uploads a logo', async ({ page }) => {
  await schoolAdminSession(page)
  await page.getByRole('link', { name: 'Settings', exact: true }).click()

  await page.getByLabel('School name').fill('Renamed E2E School')
  await page.getByLabel('Academic year (optional)').fill('2026-27')
  await page.getByLabel('Logo (PNG, JPEG or WebP, up to 1 MB)').setInputFiles({
    name: 'logo.png', mimeType: 'image/png', buffer: PNG,
  })
  await page.getByRole('button', { name: 'Save settings' }).click()

  await expect(page.getByTestId('settings-saved')).toBeVisible()
  await expect(page.getByTestId('school-name')).toHaveText('Renamed E2E School')
  await expect(page.getByTestId('school-logo')).toBeVisible()
})
