import { requireSchoolAdmin } from '@/lib/auth/guards'
import { getSchoolBranding } from '@/lib/school/branding'
import { SettingsForm } from './settings-form'

export default async function SettingsPage() {
  const { school } = await requireSchoolAdmin()
  const branding = await getSchoolBranding(school.schoolId)
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">School settings</h1>
      <SettingsForm branding={branding} timeZones={Intl.supportedValuesOf('timeZone')} />
    </div>
  )
}
