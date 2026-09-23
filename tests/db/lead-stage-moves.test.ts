import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, createTestUser, TEST_PREFIX } from './helpers'
import { createLead, leadById, moveLeadStage, SameStageError } from '@/lib/leads/leads'
import { addNote, leadTimeline } from '@/lib/leads/events'

const admin = adminClient()
const capture = () => ({
  schoolName: `${TEST_PREFIX}Move School`, contactName: 'Hina Khan', email: null,
  phone: '0300 1234567', city: 'Lahore', message: null, role: null, studentCount: null,
})
const move = (to: string, over: Record<string, string> = {}) =>
  ({ to, demoAt: '', lostReason: '', lostNote: '', ...over }) as Parameters<typeof moveLeadStage>[3]

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

async function newLead() {
  const actor = await createTestUser({ superAdmin: true })
  return { id: await createLead(admin, capture(), null), actorId: actor.id }
}

describe('moveLeadStage', () => {
  it('moves the lead and stamps when the stage changed', async () => {
    const { id, actorId } = await newLead()
    const before = (await leadById(admin, id))!.stageChangedAt
    await new Promise((r) => setTimeout(r, 10))
    await moveLeadStage(admin, id, actorId, move('contacted'))
    const after = (await leadById(admin, id))!
    expect(after.stage).toBe('contacted')
    expect(new Date(after.stageChangedAt).getTime()).toBeGreaterThan(new Date(before).getTime())
  })

  it('writes exactly one stage event naming where it came from and went', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('contacted'))
    const stageEvents = (await leadTimeline(admin, id)).filter((e) => e.kind === 'stage')
    expect(stageEvents).toHaveLength(1)
    expect(stageEvents[0]).toMatchObject({ fromStage: 'new', toStage: 'contacted' })
  })

  it('stores the demo date when a demo is scheduled', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('demo_scheduled', { demoAt: '2026-10-01T10:30' }))
    expect((await leadById(admin, id))!.demoAt).not.toBeNull()
  })

  it('stores the reason and note when a lead is lost', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('lost', { lostReason: 'other', lostNote: 'Merged school' }))
    const lead = (await leadById(admin, id))!
    expect(lead.lostReason).toBe('other')
    expect(lead.lostNote).toBe('Merged school')
  })

  it('clears the lost reason when a lost lead is reopened', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('lost', { lostReason: 'price' }))
    await moveLeadStage(admin, id, actorId, move('contacted'))
    const lead = (await leadById(admin, id))!
    expect(lead.stage).toBe('contacted')
    expect(lead.lostReason).toBeNull()
    expect(lead.lostNote).toBeNull()
  })

  it('refuses a move to the stage the lead is already in, leaving no event behind', async () => {
    const { id, actorId } = await newLead()
    await moveLeadStage(admin, id, actorId, move('contacted'))
    await expect(moveLeadStage(admin, id, actorId, move('contacted'))).rejects.toBeInstanceOf(SameStageError)
    expect((await leadTimeline(admin, id)).filter((e) => e.kind === 'stage')).toHaveLength(1)
  })
})

describe('leadTimeline', () => {
  it('returns newest first and names the person who acted', async () => {
    const actor = await createTestUser({ superAdmin: true, fullName: 'Boss Person' })
    const id = await createLead(admin, capture(), null)
    await moveLeadStage(admin, id, actor.id, move('contacted'))
    const timeline = await leadTimeline(admin, id)
    expect(timeline[0].kind).toBe('stage')
    expect(timeline[0].actorName).toBe('Boss Person')
    expect(timeline.at(-1)!.kind).toBe('created')
    expect(timeline.at(-1)!.actorName).toBeNull()
  })

  it('keeps a note with its author', async () => {
    const actor = await createTestUser({ superAdmin: true, fullName: 'Boss Person' })
    const id = await createLead(admin, capture(), null)
    await addNote(admin, id, actor.id, 'Called, principal wants a demo next week')
    const [latest] = await leadTimeline(admin, id)
    expect(latest.kind).toBe('note')
    expect(latest.body).toBe('Called, principal wants a demo next week')
  })
})
