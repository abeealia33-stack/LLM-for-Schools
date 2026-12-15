import { afterAll, describe, expect, it } from 'vitest'
import {
  addMember, adminClient, anonClient, cleanupTestData, createTestSchool, createTestUser,
  signInAs, TEST_PREFIX,
} from './helpers'

const admin = adminClient()

async function insertLead(over: Record<string, unknown> = {}) {
  return admin
    .from('leads')
    .insert({ school_name: `${TEST_PREFIX}Lead`, contact_name: 'Hina Khan', phone: '0300 1234567', ...over })
    .select('id, stage, stage_changed_at, source, seen_at')
    .single()
}

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

describe('leads table', () => {
  it('starts a new lead in the new stage, from the demo form, unseen', async () => {
    const { data, error } = await insertLead()
    expect(error).toBeNull()
    expect(data!.stage).toBe('new')
    expect(data!.source).toBe('demo')
    expect(data!.seen_at).toBeNull()
    expect(data!.stage_changed_at).not.toBeNull()
  })

  it('still requires an email or a phone number', async () => {
    const { error } = await insertLead({ phone: null, email: null })
    expect(error).not.toBeNull()
  })

  it('refuses a lost lead with no reason', async () => {
    const { error } = await insertLead({ stage: 'lost' })
    expect(error).not.toBeNull()
  })

  it('refuses the reason "other" with no note', async () => {
    const { error } = await insertLead({ stage: 'lost', lost_reason: 'other' })
    expect(error).not.toBeNull()
    const ok = await insertLead({ stage: 'lost', lost_reason: 'other', lost_note: 'Went quiet' })
    expect(ok.error).toBeNull()
  })

  it('refuses a scheduled demo with no date', async () => {
    const { error } = await insertLead({ stage: 'demo_scheduled' })
    expect(error).not.toBeNull()
    const ok = await insertLead({ stage: 'demo_scheduled', demo_at: new Date().toISOString() })
    expect(ok.error).toBeNull()
  })

  it('refuses a lead merged into itself', async () => {
    const { data } = await insertLead()
    const { error } = await admin.from('leads').update({ merged_into: data!.id }).eq('id', data!.id)
    expect(error).not.toBeNull()
  })

  it('keeps the lead when its school is deleted', async () => {
    const school = await createTestSchool()
    const { data } = await insertLead({ school_id: school.id })
    await admin.from('schools').delete().eq('id', school.id)
    const { data: after } = await admin.from('leads').select('school_id').eq('id', data!.id).single()
    expect(after!.school_id).toBeNull()
  })
})

describe('lead_events', () => {
  it('cascades when its lead is deleted', async () => {
    const { data } = await insertLead()
    await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'created' })
    await admin.from('leads').delete().eq('id', data!.id)
    const { data: events } = await admin.from('lead_events').select('id').eq('lead_id', data!.id)
    expect(events).toEqual([])
  })

  it('requires a target stage on a stage event and forbids one elsewhere', async () => {
    const { data } = await insertLead()
    const bad = await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'stage' })
    expect(bad.error).not.toBeNull()
    const alsoBad = await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'note', to_stage: 'won' })
    expect(alsoBad.error).not.toBeNull()
    const good = await admin
      .from('lead_events')
      .insert({ lead_id: data!.id, kind: 'stage', from_stage: 'new', to_stage: 'contacted' })
    expect(good.error).toBeNull()
  })
})

describe('leads visibility', () => {
  it('shows leads and events to the super admin only', async () => {
    const { data } = await insertLead()
    await admin.from('lead_events').insert({ lead_id: data!.id, kind: 'created' })

    const boss = await signInAs(await createTestUser({ superAdmin: true }))
    const { data: bossLeads } = await boss.from('leads').select('id').eq('id', data!.id)
    expect(bossLeads).toHaveLength(1)
    const { data: bossEvents } = await boss.from('lead_events').select('id').eq('lead_id', data!.id)
    expect(bossEvents).toHaveLength(1)

    const school = await createTestSchool()
    const schoolAdmin = await createTestUser()
    await addMember(school.id, schoolAdmin.id, 'admin')
    const client = await signInAs(schoolAdmin)
    expect((await client.from('leads').select('id')).data).toEqual([])
    expect((await client.from('lead_events').select('id')).data).toEqual([])

    expect((await anonClient().from('leads').select('id')).data ?? []).toEqual([])
  })

  it('refuses writes from a signed-out visitor', async () => {
    const { error } = await anonClient()
      .from('leads')
      .insert({ school_name: `${TEST_PREFIX}Spam`, contact_name: 'Bot', email: 'bot@example.com' })
    expect(error).not.toBeNull()
  })
})
