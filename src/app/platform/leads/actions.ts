'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { toFieldErrors } from '@/lib/platform/validation'
import { moveFromForm, moveSchema, noteSchema, followUpSchema, leadEditFromForm, leadEditSchema } from '@/lib/leads/validation'
import { editLead, LeadNotFoundError, moveLeadStage, SameStageError, setFollowUp } from '@/lib/leads/leads'
import { addNote } from '@/lib/leads/events'
import { mergeLeads, SelfMergeError } from '@/lib/leads/duplicates'

const uuid = z.uuid()

export type MoveState = { error: string | null; wonLeadId: string | null }
export type LeadFormState = { errors: Record<string, string>; done: boolean }

function refresh(leadId: string) {
  revalidatePath('/platform/leads')
  revalidatePath(`/platform/leads/${leadId}`)
  revalidatePath('/platform')
}

export async function moveStageAction(
  leadId: string,
  _prev: MoveState,
  formData: FormData,
): Promise<MoveState> {
  const ctx = await requireSuperAdmin()
  const parsed = moveSchema.safeParse(moveFromForm(formData))
  if (!parsed.success) {
    return { error: Object.values(toFieldErrors(parsed.error))[0] ?? 'Check the form', wonLeadId: null }
  }
  try {
    await moveLeadStage(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data)
  } catch (e) {
    if (e instanceof SameStageError || e instanceof LeadNotFoundError) {
      return { error: e.message, wonLeadId: null }
    }
    throw e
  }
  refresh(leadId)
  // SA-14: winning a lead offers to turn it into a school, prefilled.
  return { error: null, wonLeadId: parsed.data.to === 'won' ? leadId : null }
}

export async function addNoteAction(
  leadId: string,
  _prev: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  const parsed = noteSchema.safeParse({ body: String(formData.get('body') ?? '') })
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), done: false }
  await addNote(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data.body)
  refresh(leadId)
  return { errors: {}, done: true }
}

export async function editLeadAction(
  leadId: string,
  _prev: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  const parsed = leadEditSchema.safeParse(leadEditFromForm(formData))
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), done: false }
  await editLead(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data)
  refresh(leadId)
  return { errors: {}, done: true }
}

export async function setFollowUpAction(
  leadId: string,
  _prev: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  const parsed = followUpSchema.safeParse({ date: String(formData.get('date') ?? '') })
  if (!parsed.success) return { errors: toFieldErrors(parsed.error), done: false }
  await setFollowUp(createAdminClient(), uuid.parse(leadId), ctx.userId, parsed.data.date)
  refresh(leadId)
  return { errors: {}, done: true }
}

export async function mergeLeadsAction(
  winnerId: string,
  loserId: string,
  _prev: LeadFormState,
  _formData: FormData,
): Promise<LeadFormState> {
  const ctx = await requireSuperAdmin()
  try {
    await mergeLeads(createAdminClient(), uuid.parse(winnerId), uuid.parse(loserId), ctx.userId)
  } catch (e) {
    if (e instanceof SelfMergeError) return { errors: { merge: e.message }, done: false }
    throw e
  }
  refresh(winnerId)
  return { errors: {}, done: true }
}
