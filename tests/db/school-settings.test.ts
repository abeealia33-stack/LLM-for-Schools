import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, cleanupTestData, createTestSchool } from './helpers'
import { InvalidLogoError, MAX_LOGO_BYTES, updateSchoolSettings, uploadSchoolLogo } from '@/lib/school/settings'
import { logoPublicUrl } from '@/lib/school/logo-url'

afterAll(cleanupTestData)

// 1×1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
const png = () => new File([PNG], 'logo.png', { type: 'image/png' })

describe('updateSchoolSettings', () => {
  it('saves name, colour, time zone and academic year', async () => {
    const school = await createTestSchool()
    await updateSchoolSettings(adminClient(), school.id, {
      name: 'Renamed School', brandColor: '#15803d', timeZone: 'Asia/Karachi', academicYear: '2026-27',
    })
    const { data } = await adminClient()
      .from('schools').select('name, brand_color, time_zone, academic_year').eq('id', school.id).single()
    expect(data).toEqual({ name: 'Renamed School', brand_color: '#15803d', time_zone: 'Asia/Karachi', academic_year: '2026-27' })
  })
})

describe('uploadSchoolLogo', () => {
  it('stores the logo publicly and replaces the previous file', async () => {
    const school = await createTestSchool()
    const first = await uploadSchoolLogo(adminClient(), school.id, png())
    expect(first).toMatch(new RegExp(`^${school.id}/logo-\\d+\\.png$`))

    const res = await fetch(logoPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL!, first)!)
    expect(res.status).toBe(200)

    await new Promise((r) => setTimeout(r, 5)) // distinct Date.now() in the file name
    const second = await uploadSchoolLogo(adminClient(), school.id, png())
    const { data: row } = await adminClient().from('schools').select('logo_path').eq('id', school.id).single()
    expect(row?.logo_path).toBe(second)

    const { data: files } = await adminClient().storage.from('school-logos').list(school.id)
    expect(files?.map((f) => `${school.id}/${f.name}`)).toEqual([second])
  })

  it('rejects other file types, empty files and files over 1 MB', async () => {
    const school = await createTestSchool()
    await expect(uploadSchoolLogo(adminClient(), school.id, new File(['x'], 'logo.gif', { type: 'image/gif' })))
      .rejects.toBeInstanceOf(InvalidLogoError)
    await expect(uploadSchoolLogo(adminClient(), school.id, new File([], 'logo.png', { type: 'image/png' })))
      .rejects.toBeInstanceOf(InvalidLogoError)
    await expect(uploadSchoolLogo(adminClient(), school.id, new File([new Uint8Array(MAX_LOGO_BYTES + 1)], 'big.png', { type: 'image/png' })))
      .rejects.toBeInstanceOf(InvalidLogoError)
  })
})
