'use client'
import { useActionState } from 'react'
import { saveSettingsAction, type SettingsState } from './actions'
import { SubmitButton } from '@/components/submit-button'
import type { SchoolBranding } from '@/lib/school/branding'

export function SettingsForm({ branding, timeZones }: { branding: SchoolBranding; timeZones: string[] }) {
  const [state, action] = useActionState<SettingsState, FormData>(saveSettingsAction, { errors: {}, saved: false })
  const e = state.errors

  return (
    <form action={action} className="card space-y-4">
      <label className="block">
        <span className="text-sm font-medium">School name</span>
        <input name="name" defaultValue={branding.name} required className="input" />
        {e.name && <p className="field-error">{e.name}</p>}
      </label>

      <label className="block">
        <span className="text-sm font-medium">Brand colour</span>
        <input name="brandColor" type="color" defaultValue={branding.brandColor} className="mt-1 block h-10 w-20 rounded border border-gray-300" />
        {e.brandColor && <p className="field-error">{e.brandColor}</p>}
      </label>

      <label className="block">
        <span className="text-sm font-medium">Time zone</span>
        <select name="timeZone" defaultValue={branding.timeZone} className="input">
          {timeZones.map((tz) => (
            <option key={tz} value={tz}>{tz}</option>
          ))}
        </select>
        {e.timeZone && <p className="field-error">{e.timeZone}</p>}
      </label>

      <label className="block">
        <span className="text-sm font-medium">Academic year (optional)</span>
        <input name="academicYear" defaultValue={branding.academicYear ?? ''} placeholder="2026-27" className="input" />
        {e.academicYear && <p className="field-error">{e.academicYear}</p>}
      </label>

      <div className="space-y-2">
        <label className="block">
          <span className="text-sm font-medium">Logo (PNG, JPEG or WebP, up to 1 MB)</span>
          <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full text-sm" />
        </label>
        {branding.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={branding.logoUrl} alt="Current logo" className="h-16 w-16 rounded border border-gray-200 object-contain" />
        )}
        {e.logo && <p className="field-error">{e.logo}</p>}
      </div>

      {state.saved && (
        <p className="text-sm text-green-700" data-testid="settings-saved">Settings saved.</p>
      )}
      <SubmitButton pendingText="Saving…" className="btn-primary">Save settings</SubmitButton>
    </form>
  )
}
