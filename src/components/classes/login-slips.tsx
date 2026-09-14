'use client'
import { studentSlipMessage, whatsappShareUrl } from '@/lib/accounts/share-message'
import type { StudentSlip } from '@/lib/students/add-student'

export function LoginSlips({ schoolName, slips }: { schoolName: string; slips: StudentSlip[] }) {
  if (slips.length === 0) return null

  return (
    <section className="space-y-3" data-testid="login-slips">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="font-medium">Login slips ({slips.length})</p>
        <button type="button" className="btn-secondary" onClick={() => window.print()}>Print slips</button>
      </div>
      <p className="text-sm text-gray-600 print:hidden">These passwords are shown only once. Share or print them now.</p>
      <ul className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
        {slips.map((slip) => (
          <li
            key={slip.studentId}
            className="card space-y-2 break-inside-avoid border-green-300 bg-green-50 print:border-gray-400 print:bg-white print:shadow-none"
            data-testid="login-slip"
          >
            <p className="font-semibold">
              {schoolName}: {slip.student.fullName}
              <span className="block text-sm font-normal text-gray-600">{slip.className} · Roll {slip.rollNo}</span>
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-gray-600">Parent login</dt>
              <dd className="break-all font-mono" data-testid="slip-guardian-login">{slip.guardian.login}</dd>
              <dt className="text-gray-600">Parent password</dt>
              <dd className="font-mono" data-testid="slip-guardian-password">{slip.guardian.temporaryPassword}</dd>
              <dt className="text-gray-600">Student login</dt>
              <dd className="break-all font-mono" data-testid="slip-student-login">{slip.student.login}</dd>
              <dt className="text-gray-600">Student password</dt>
              <dd className="font-mono" data-testid="slip-student-password">{slip.student.temporaryPassword}</dd>
            </dl>
            <p className="text-xs text-gray-600">Log in with these details, then choose a new password.</p>
            <button
              type="button"
              className="btn-secondary print:hidden"
              onClick={() =>
                window.open(
                  whatsappShareUrl(studentSlipMessage({ schoolName, appUrl: window.location.origin, ...slip })),
                  '_blank',
                  'noopener',
                )
              }
            >
              Share on WhatsApp
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
