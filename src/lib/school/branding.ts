import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { publicEnv } from '@/lib/env'
import { logoPublicUrl } from './logo-url'

export type SchoolBranding = {
  id: string
  name: string
  slug: string
  brandColor: string
  logoPath: string | null
  logoUrl: string | null
  timeZone: string
  academicYear: string | null
}

export const getSchoolBranding = cache(async (schoolId: string): Promise<SchoolBranding> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('schools')
    .select('id, name, slug, brand_color, logo_path, time_zone, academic_year')
    .eq('id', schoolId)
    .single()
  if (error) throw error
  return {
    id: data.id,
    name: data.name,
    slug: data.slug,
    brandColor: data.brand_color,
    logoPath: data.logo_path,
    logoUrl: logoPublicUrl(publicEnv().supabaseUrl, data.logo_path),
    timeZone: data.time_zone,
    academicYear: data.academic_year,
  }
})
