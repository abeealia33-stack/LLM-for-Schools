import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, createTestUser, signInAs, TEST_PREFIX } from './helpers'
import {
  createLead, dueFollowUps, editLead, leadById, listLeads, markLeadSeen, setFollowUp,
  tooManyFromIp, unseenLeadCount,
} from '@/lib/leads/leads'

const admin = adminClient()

const capture = (over: Record<string, unknown> = {}) => ({
  schoolName: `${TEST_PREFIX}City School`, contactName: 'Hina Khan', email: null,
  phone: '0300 1234567', city: 'Lahore', message: 'Six hundred students.',
  role: 'principal' as const, studentCount: 600, ...over,
})

const allFilters = { view: 'table' as const, q: '', stage: null, city: '', source: null, from: null, to: null }

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

describe('createLead', () => {
  it('stores every captured field', async () => {
    const id = await createLead(admin, capture(), null)
    const lead = await leadById(admin, id)
    expect(lead).toMatchObject({
      schoolName: `${TEST_PREFIX}City School`, contactName: 'Hina Khan', phone: '0300 1234567',
      city: 'Lahore', role: 'principal', studentCount: 600, stage: 'new', source: 'demo', seenAt: null,
    })
  })

  it('records a created event so the timeline starts at the beginning', async () => {
    const id = await createLead(admin, capture(), null)
    const { data } = await admin.from('lead_events').select('kind, actor_id').eq('lead_id', id)
    expect(data).toEqual([{ kind: 'created', actor_id: null }])
  })
})

describe('tooManyFromIp', () => {
  it('allows the first five and refuses the sixth within the hour', async () => {
    const ip = `hash-${Date.now()}`
    for (let i = 0; i < 5; i++) {
      expect(await tooManyFromIp(admin, ip)).toBe(false)
      await createLead(admin, capture(), ip)
    }
    expect(await tooManyFromIp(admin, ip)).toBe(true)
  })

  it('ignores submissions older than an hour', async () => {
    const ip = `hash-old-${Date.now()}`
    for (let i = 0; i < 5; i++) await createLead(admin, capture(), ip)
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
    await admin.from('leads').update({ created_at: old }).eq('ip_hash', ip)
    expect(await tooManyFromIp(admin, ip)).toBe(false)
  })

  it('never throttles a submission with no ip', async () => {
    expect(await tooManyFromIp(admin, null)).toBe(false)
  })
})

describe('listLeads', () => {
  it('searches school, contact and phone', async () => {
    const id = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Beaconhouse` }), null)
    expect((await listLeads(admin, { ...allFilters, q: 'beacon' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, q: 'Hina' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, q: '1234567' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, q: 'nobody' })).map((l) => l.id)).not.toContain(id)
  })

  it('filters by city and source', async () => {
    const id = await createLead(admin, capture({ city: 'Multan' }), null)
    expect((await listLeads(admin, { ...allFilters, city: 'multan' })).map((l) => l.id)).toContain(id)
    expect((await listLeads(admin, { ...allFilters, city: 'Quetta' })).map((l) => l.id)).not.toContain(id)
    expect((await listLeads(admin, { ...allFilters, source: 'contact' })).map((l) => l.id)).not.toContain(id)
  })

  it('hides leads that were merged into another', async () => {
    const winner = await createLead(admin, capture(), null)
    const loser = await createLead(admin, capture(), null)
    await admin.from('leads').update({ merged_into: winner }).eq('id', loser)
    const ids = (await listLeads(admin, allFilters)).map((l) => l.id)
    expect(ids).toContain(winner)
    expect(ids).not.toContain(loser)
  })
})

describe('markLeadSeen and unseenLeadCount', () => {
  it('counts only leads nobody has opened', async () => {
    const id = await createLead(admin, capture(), null)
    const before = await unseenLeadCount(admin)
    await markLeadSeen(admin, id)
    expect(await unseenLeadCount(admin)).toBe(before - 1)
  })

  it('keeps the first time it was opened rather than restamping it', async () => {
    const id = await createLead(admin, capture(), null)
    await markLeadSeen(admin, id)
    const first = (await leadById(admin, id))!.seenAt
    await markLeadSeen(admin, id)
    expect((await leadById(admin, id))!.seenAt).toBe(first)
  })
})

describe('editLead', () => {
  it('saves the change and records which fields changed', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture(), null)
    await editLead(admin, id, actor.id, {
      schoolName: `${TEST_PREFIX}Renamed`, contactName: 'Hina Khan', email: 'hina@example.edu',
      phone: '0300 1234567', city: 'Lahore', role: 'owner', studentCount: 700,
    })
    const lead = await leadById(admin, id)
    expect(lead!.schoolName).toBe(`${TEST_PREFIX}Renamed`)
    const { data } = await admin.from('lead_events').select('kind, body').eq('lead_id', id).eq('kind', 'edit')
    expect(data![0].body).toContain('school name')
    expect(data![0].body).toContain('role')
    expect(data![0].body).not.toContain('phone')
  })

  it('records nothing when nothing actually changed', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture({ email: null }), null)
    const lead = (await leadById(admin, id))!
    await editLead(admin, id, actor.id, {
      schoolName: lead.schoolName, contactName: lead.contactName, email: lead.email,
      phone: lead.phone, city: lead.city, role: lead.role, studentCount: lead.studentCount,
    })
    const { data } = await admin.from('lead_events').select('id').eq('lead_id', id).eq('kind', 'edit')
    expect(data).toEqual([])
  })
})

describe('follow-ups', () => {
  it('lists overdue and today, soonest first, and leaves the future alone', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const today = '2026-09-22'
    const overdue = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Overdue` }), null)
    const due = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Today` }), null)
    const later = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Later` }), null)
    await setFollowUp(admin, overdue, actor.id, '2026-09-18')
    await setFollowUp(admin, due, actor.id, today)
    await setFollowUp(admin, later, actor.id, '2026-10-05')

    const ids = (await dueFollowUps(admin, today)).map((r) => r.id)
    expect(ids).toContain(overdue)
    expect(ids).toContain(due)
    expect(ids).not.toContain(later)
    expect(ids.indexOf(overdue)).toBeLessThan(ids.indexOf(due))
  })

  it('drops a follow-up when the date is cleared', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture(), null)
    await setFollowUp(admin, id, actor.id, '2026-09-18')
    await setFollowUp(admin, id, actor.id, null)
    expect((await dueFollowUps(admin, '2026-09-22')).map((r) => r.id)).not.toContain(id)
  })
})

describe('lead visibility through a session', () => {
  it('lets the super admin list leads and everyone else see none', async () => {
    const id = await createLead(admin, capture(), null)
    const boss = await signInAs(await createTestUser({ superAdmin: true }))
    expect((await listLeads(boss, allFilters)).map((l) => l.id)).toContain(id)

    const nobody = await signInAs(await createTestUser())
    expect(await listLeads(nobody, allFilters)).toEqual([])
  })
})
