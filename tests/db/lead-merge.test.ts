import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, createTestSchool, createTestUser, TEST_PREFIX } from './helpers'
import { createLead, leadById, listLeads } from '@/lib/leads/leads'
import { addNote, leadTimeline } from '@/lib/leads/events'
import { findDuplicates, mergeLeads, SelfMergeError } from '@/lib/leads/duplicates'

const admin = adminClient()
const allFilters = { view: 'table' as const, q: '', stage: null, city: '', source: null, from: null, to: null }

const capture = (over: Record<string, unknown> = {}) => ({
  schoolName: `${TEST_PREFIX}Dup School`, contactName: 'Hina Khan', email: null,
  phone: '0300 1234567', city: null, message: null, role: null, studentCount: null, ...over,
})

afterAll(async () => {
  await admin.from('leads').delete().like('school_name', `${TEST_PREFIX}%`)
  await cleanupTestData()
})

describe('findDuplicates', () => {
  it('flags another lead with the same number written differently', async () => {
    const first = await createLead(admin, capture(), null)
    const second = await createLead(admin, capture({ phone: '+92 300 123-4567' }), null)
    const matches = await findDuplicates(admin, (await leadById(admin, second))!)
    expect(matches.map((m) => m.id)).toContain(first)
  })

  it('flags an existing school with the same contact number', async () => {
    const school = await createTestSchool()
    await admin.from('schools').update({ contact_phone: '0300 9999999' }).eq('id', school.id)
    const id = await createLead(admin, capture({ phone: '03009999999' }), null)
    const matches = await findDuplicates(admin, (await leadById(admin, id))!)
    expect(matches.find((m) => m.kind === 'school')?.id).toBe(school.id)
  })

  it('finds nothing for a lead nobody else matches', async () => {
    const id = await createLead(admin, capture({ phone: '0300 5550000' }), null)
    expect(await findDuplicates(admin, (await leadById(admin, id))!)).toEqual([])
  })
})

describe('mergeLeads', () => {
  it('keeps both histories and takes the loser off the board', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const winner = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Winner` }), null)
    const loser = await createLead(admin, capture({ schoolName: `${TEST_PREFIX}Loser`, city: 'Multan' }), null)
    await addNote(admin, loser, actor.id, 'Called the principal')

    await mergeLeads(admin, winner, loser, actor.id)

    const timeline = await leadTimeline(admin, winner)
    expect(timeline.map((e) => e.body)).toContain('Called the principal')
    expect(timeline.some((e) => e.kind === 'merge')).toBe(true)
    // the winner had no city of its own, so it takes the loser's
    expect((await leadById(admin, winner))!.city).toBe('Multan')
    expect((await listLeads(admin, allFilters)).map((l) => l.id)).not.toContain(loser)
  })

  it('refuses to merge a lead into itself', async () => {
    const actor = await createTestUser({ superAdmin: true })
    const id = await createLead(admin, capture(), null)
    await expect(mergeLeads(admin, id, id, actor.id)).rejects.toBeInstanceOf(SelfMergeError)
  })
})
