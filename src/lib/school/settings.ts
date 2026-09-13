import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { bestEffort } from '@/lib/accounts/best-effort'
import type { SchoolSettingsInput } from './validation'

export const MAX_LOGO_BYTES = 1048576
const LOGO_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

export class InvalidLogoError extends Error {}

export async function updateSchoolSettings(admin: SupabaseClient, schoolId: string, input: SchoolSettingsInput) {
  const { error } = await admin
    .from('schools')
    .update({
      name: input.name,
      brand_color: input.brandColor,
      time_zone: input.timeZone,
      academic_year: input.academicYear,
    })
    .eq('id', schoolId)
  if (error) throw error
}

export async function uploadSchoolLogo(admin: SupabaseClient, schoolId: string, file: File): Promise<string> {
  const ext = LOGO_EXTENSIONS[file.type]
  if (!ext) throw new InvalidLogoError('Use a PNG, JPEG or WebP image')
  if (file.size === 0) throw new InvalidLogoError('Choose an image file')
  if (file.size > MAX_LOGO_BYTES) throw new InvalidLogoError('Use an image of 1 MB or less')

  const { data: current, error: readErr } = await admin.from('schools').select('logo_path').eq('id', schoolId).single()
  if (readErr) throw readErr

  const path = `${schoolId}/logo-${Date.now()}.${ext}`
  const bucket = admin.storage.from('school-logos')
  const { error: uploadErr } = await bucket.upload(path, Buffer.from(await file.arrayBuffer()), {
    contentType: file.type,
    upsert: false,
  })
  if (uploadErr) throw uploadErr

  const { error: updateErr } = await admin.from('schools').update({ logo_path: path }).eq('id', schoolId)
  if (updateErr) {
    await bestEffort(`remove uploaded logo ${path}`, () => bucket.remove([path]))
    throw updateErr
  }

  const previous = current.logo_path as string | null
  if (previous) await bestEffort(`remove old logo ${previous}`, () => bucket.remove([previous]))
  return path
}
