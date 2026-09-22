import { afterAll, describe, expect, it } from 'vitest'
import { addMember, adminClient, anonClient, cleanupTestData, createTestSchool, createTestUser, signInAs } from './helpers'
import { listDemoRequests, markDemoRequestContacted, recordDemoRequest } from '@/lib/marketing/demo-requests'
import { TEST_PREFIX } from './helpers'

afterAll(async () => {
  await adminClient().from('demo_requests').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

const request = (over: Partial<Parameters<typeof recordDemoRequest>[1]> = {}) => ({
  schoolName: `${TEST_PREFIX}City School`,
  contactName: 'Hina Khan',
  email: 'hina@example.edu',
  phone: null,
  city: 'Lahore',
  message: 'We have 600 students.',
  website: '',
  ...over,
})

describe('recordDemoRequest', () => {
  it('stores a request as new', async () => {
    const id = await recordDemoRequest(adminClient(), request())
    const { data } = await adminClient()
      .from('demo_requests')
      .select('school_name, contact_name, email, phone, city, message, status')
      .eq('id', id)
      .single()
    expect(data).toEqual({
      school_name: `${TEST_PREFIX}City School`,
      contact_name: 'Hina Khan',
      email: 'hina@example.edu',
      phone: null,
      city: 'Lahore',
      message: 'We have 600 students.',
      status: 'new',
    })
  })

  it('accepts a phone number instead of an email', async () => {
    const id = await recordDemoRequest(adminClient(), request({ email: null, phone: '0300 1234567' }))
    expect(id).toBeTruthy()
  })

  it('refuses a request with neither an email nor a phone number', async () => {
    await expect(recordDemoRequest(adminClient(), request({ email: null, phone: null }))).rejects.toThrow()
  })
})

describe('demo request visibility', () => {
  it('lets the super admin read and mark requests contacted', async () => {
    const id = await recordDemoRequest(adminClient(), request())
    const superAdmin = await signInAs(await createTestUser({ superAdmin: true }))

    const rows = await listDemoRequests(superAdmin)
    expect(rows.map((r) => r.id)).toContain(id)

    await markDemoRequestContacted(adminClient(), id)
    const after = await listDemoRequests(superAdmin)
    expect(after.find((r) => r.id === id)?.status).toBe('contacted')
  })

  it('lists requests still to answer before the ones already contacted', async () => {
    const answered = await recordDemoRequest(adminClient(), request({ schoolName: `${TEST_PREFIX}Answered` }))
    await markDemoRequestContacted(adminClient(), answered)
    const waiting = await recordDemoRequest(adminClient(), request({ schoolName: `${TEST_PREFIX}Waiting` }))

    const superAdmin = await signInAs(await createTestUser({ superAdmin: true }))
    const rows = await listDemoRequests(superAdmin)
    expect(rows.findIndex((r) => r.id === waiting)).toBeLessThan(rows.findIndex((r) => r.id === answered))
  })

  it('hides requests from school admins, teachers and signed-out visitors', async () => {
    await recordDemoRequest(adminClient(), request())
    const school = await createTestSchool()

    const schoolAdmin = await createTestUser()
    await addMember(school.id, schoolAdmin.id, 'admin')
    const teacher = await createTestUser()
    await addMember(school.id, teacher.id, 'teacher')

    for (const user of [schoolAdmin, teacher]) {
      const client = await signInAs(user)
      const { data } = await client.from('demo_requests').select('id')
      expect(data).toEqual([])
    }

    const { data: anonRows } = await anonClient().from('demo_requests').select('id')
    expect(anonRows ?? []).toEqual([])
  })

  it('refuses writes from a signed-out visitor', async () => {
    const { error } = await anonClient()
      .from('demo_requests')
      .insert({ school_name: `${TEST_PREFIX}Spam`, contact_name: 'Bot', email: 'bot@example.com' })
    expect(error).not.toBeNull()
  })
})
