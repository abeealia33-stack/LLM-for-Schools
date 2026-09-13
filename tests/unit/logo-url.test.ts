import { describe, expect, it } from 'vitest'
import { logoPublicUrl } from '@/lib/school/logo-url'

describe('logoPublicUrl', () => {
  it('builds the public storage URL for a logo path', () => {
    expect(logoPublicUrl('https://abc.supabase.co', 'school-1/logo-1.png')).toBe(
      'https://abc.supabase.co/storage/v1/object/public/school-logos/school-1/logo-1.png',
    )
  })
  it('returns null when there is no logo', () => {
    expect(logoPublicUrl('https://abc.supabase.co', null)).toBeNull()
  })
})
