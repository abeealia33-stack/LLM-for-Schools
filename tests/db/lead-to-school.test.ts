import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, TEST_PREFIX } from './helpers'
import { randomUUID } from 'node:crypto'
import { createLead, leadById } from '@/lib/leads/leads'
import { createSchoolWithAdmin } from '@/lib/platform/schools'

const admin = adminClient()

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

const school = (slug: string) => ({
  name: `${TEST_PREFIX}Won School`, slug, city: 'Lahore', contactName: 'Hina Khan',
  contactPhone: '0300 1234567', timeZone: 'Asia/Karachi',
  admin: { fullName: 'Hina Khan', email: null, phone: '0300 1234567' },
})

describe('createSchoolWithAdmin with a lead', () => {
  it('links the lead to the school it became', async () => {
    const leadId = await createLead(
      admin,
      {
        schoolName: `${TEST_PREFIX}Won School`, contactName: 'Hina Khan', email: null,
        phone: '0300 1234567', city: 'Lahore', message: null, role: 'principal', studentCount: 600,
      },
      null,
    )
    const slug = `${TEST_PREFIX}${randomUUID().slice(0, 8)}`
    const { schoolId } = await createSchoolWithAdmin(admin, school(slug), 'accounts.example.com', leadId)

    expect((await leadById(admin, leadId))!.schoolId).toBe(schoolId)
  })

  it('still creates a school when no lead is given', async () => {
    const slug = `${TEST_PREFIX}${randomUUID().slice(0, 8)}`
    const { schoolId } = await createSchoolWithAdmin(admin, school(slug), 'accounts.example.com')
    expect(schoolId).toBeTruthy()
  })
})
