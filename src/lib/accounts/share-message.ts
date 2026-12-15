export function credentialsMessage(i: {
  schoolName: string
  fullName: string
  login: string
  temporaryPassword: string
  appUrl: string
}): string {
  return [
    `${i.schoolName} – ClassBoard login for ${i.fullName}`,
    `Open: ${i.appUrl}/login`,
    `Login: ${i.login}`,
    `Temporary password: ${i.temporaryPassword}`,
    'You will be asked to set a new password.',
  ].join('\n')
}

export function whatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`
}

export function studentSlipMessage(i: {
  schoolName: string
  className: string
  appUrl: string
  student: { fullName: string; login: string; temporaryPassword: string }
  guardian: { login: string; temporaryPassword: string }
}): string {
  return [
    `${i.schoolName} – ClassBoard logins for ${i.student.fullName} (${i.className})`,
    `Open: ${i.appUrl}/login`,
    '',
    `Parent login: ${i.guardian.login}`,
    `Parent temporary password: ${i.guardian.temporaryPassword}`,
    '',
    `Student login: ${i.student.login}`,
    `Student temporary password: ${i.student.temporaryPassword}`,
    '',
    'You will be asked to set a new password.',
  ].join('\n')
}
