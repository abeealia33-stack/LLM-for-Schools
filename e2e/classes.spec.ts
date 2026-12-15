import { expect, test, type Browser, type Page } from '@playwright/test'
import { addMember, adminClient, createTestClass, createTestSchool, createTestUser } from '../tests/db/helpers'
import { login } from './login'

async function teacherIn(schoolId: string, fullName: string, canCreateClasses = false) {
  const user = await createTestUser({ fullName })
  await addMember(schoolId, user.id, 'teacher')
  if (canCreateClasses) {
    await adminClient().from('memberships').update({ can_create_classes: true }).eq('school_id', schoolId).eq('user_id', user.id)
  }
  return user
}

async function signedInPage(browser: Browser, loginId: string, password: string, home: RegExp) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await login(page, loginId, password)
  await expect(page).toHaveURL(home)
  return page
}

async function firstLogin(page: Page, loginId: string, temporaryPassword: string) {
  await login(page, loginId, temporaryPassword)
  await expect(page).toHaveURL(/\/change-password$/)
  await page.getByLabel('Current (temporary) password').fill(temporaryPassword)
  await page.getByLabel('New password').fill('FamilyPass123')
  await page.getByLabel('Type it again').fill('FamilyPass123')
  await page.getByRole('button', { name: 'Save password' }).click()
}

async function addStudent(page: Page, fullName: string, rollNo: string) {
  await page.getByLabel('Student name').fill(fullName)
  await page.getByLabel('Roll number').fill(rollNo)
  await page.getByRole('button', { name: 'Add student' }).click()
  const slip = page.getByTestId('login-slip').filter({ hasText: fullName })
  await expect(slip).toBeVisible()
  return {
    studentLogin: await slip.getByTestId('slip-student-login').innerText(),
    studentPassword: await slip.getByTestId('slip-student-password').innerText(),
    guardianLogin: await slip.getByTestId('slip-guardian-login').innerText(),
    guardianPassword: await slip.getByTestId('slip-guardian-password').innerText(),
  }
}

test('a permitted teacher creates a class, assigns a subject teacher and adds a student', async ({ page, browser }) => {
  const school = await createTestSchool()
  const classTeacher = await teacherIn(school.id, 'Bilal Teacher', true)
  const subjectTeacher = await teacherIn(school.id, 'Asma Subject')

  await login(page, classTeacher.email, classTeacher.password)
  await expect(page).toHaveURL(/\/teacher$/)
  await page.getByLabel('Class name').fill('Grade 7B')
  await page.getByRole('button', { name: 'Create class' }).click()
  await expect(page).toHaveURL(/\/teacher\/classes\/[0-9a-f-]{36}$/)
  await expect(page.getByTestId('class-name')).toHaveText('Grade 7B')

  await page.getByRole('link', { name: 'Subjects & teachers' }).click()
  await page.getByLabel('Subject', { exact: true }).fill('Maths')
  // A label wrapping a <select> also includes option text, so target the control by name
  await page.locator('select[name="teacherId"]').selectOption({ label: 'Asma Subject' })
  await page.getByRole('button', { name: 'Assign subject' }).click()
  await expect(page.getByTestId('subject-row')).toContainText('Asma Subject')

  await page.getByRole('link', { name: 'Students', exact: true }).click()
  const slip = await addStudent(page, 'Ali Khan', '1')
  expect(slip.studentLogin).toBe(`ali.7b@${school.slug}`)
  expect(slip.guardianLogin).toBe(`ali.7b.parent@${school.slug}`)
  await expect(page.getByTestId('student-row')).toContainText('Ali Khan')

  const guardianContext = await browser.newContext()
  const guardianPage = await guardianContext.newPage()
  await firstLogin(guardianPage, slip.guardianLogin, slip.guardianPassword)
  await expect(guardianPage).toHaveURL(/\/diary$/)
  await guardianContext.close()

  const subjectPage = await signedInPage(browser, subjectTeacher.email, subjectTeacher.password, /\/teacher$/)
  const card = subjectPage.getByTestId('class-card').filter({ hasText: 'Grade 7B' })
  await expect(card).toContainText('1 student')
  await expect(card).toContainText('Maths')
  await card.click()
  await expect(subjectPage.getByTestId('student-row')).toContainText('Ali Khan')
  await expect(subjectPage.getByRole('button', { name: 'Add student' })).toHaveCount(0)
  await subjectPage.context().close()
})

test('an admin creates a class; removing its only student blocks the guardian', async ({ page, browser }) => {
  const school = await createTestSchool()
  const admin = await createTestUser({ fullName: 'Principal' })
  await addMember(school.id, admin.id, 'admin')
  await teacherIn(school.id, 'Bilal Teacher')

  await login(page, admin.email, admin.password)
  await expect(page).toHaveURL(/\/admin$/)
  await page.getByRole('link', { name: 'Classes', exact: true }).click()
  await page.getByLabel('Class name').fill('Grade 8')
  await page.locator('select[name="classTeacherId"]').selectOption({ label: 'Bilal Teacher' })
  await page.getByRole('button', { name: 'Create class' }).click()
  await expect(page.getByTestId('class-name')).toHaveText('Grade 8')
  await expect(page.getByText('Class teacher: Bilal Teacher')).toBeVisible()

  const slip = await addStudent(page, 'Sara Ahmed', '5')
  const guardianContext = await browser.newContext()
  const guardianPage = await guardianContext.newPage()
  await firstLogin(guardianPage, slip.guardianLogin, slip.guardianPassword)
  await expect(guardianPage).toHaveURL(/\/diary$/)

  page.once('dialog', (d) => d.accept())
  await page.getByTestId('student-row').filter({ hasText: 'Sara Ahmed' }).getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByTestId('student-row')).toHaveCount(0)

  await guardianPage.reload()
  await expect(guardianPage).toHaveURL(/\/login\?error=no-access$/)
  await guardianContext.close()

  await page.getByRole('link', { name: 'Dashboard' }).click()
  await expect(page.getByTestId('tile-classes')).toContainText('1')
  await expect(page.getByTestId('tile-students')).toContainText('0')
})

test('a teacher cannot open a class they do not teach', async ({ page }) => {
  const school = await createTestSchool()
  const teacher = await teacherIn(school.id, 'Outside Teacher')
  const klass = await createTestClass(school.id, { name: 'Grade 9' })

  await login(page, teacher.email, teacher.password)
  await expect(page).toHaveURL(/\/teacher$/)
  await page.goto(`/teacher/classes/${klass.id}`)
  await expect(page.getByText('This page could not be found')).toBeVisible()
  await expect(page.getByText('Grade 9')).toHaveCount(0)
})
