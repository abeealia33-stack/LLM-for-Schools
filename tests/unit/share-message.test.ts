import { describe, expect, it } from 'vitest'
import { credentialsMessage, studentSlipMessage, whatsappShareUrl } from '@/lib/accounts/share-message'

describe('credentialsMessage', () => {
  it('lists the app link, login and temporary password', () => {
    const msg = credentialsMessage({
      schoolName: 'City School', fullName: 'Asad Ali', login: 'admin@city-school',
      temporaryPassword: 'Ab3dEf7hJk', appUrl: 'https://classboard.example',
    })
    expect(msg).toBe(
      [
        'City School – ClassBoard login for Asad Ali',
        'Open: https://classboard.example/login',
        'Login: admin@city-school',
        'Temporary password: Ab3dEf7hJk',
        'You will be asked to set a new password.',
      ].join('\n'),
    )
  })
})

describe('whatsappShareUrl', () => {
  it('encodes the message for wa.me', () => {
    expect(whatsappShareUrl('Login: a@b\nPass: x&y')).toBe('https://wa.me/?text=Login%3A%20a%40b%0APass%3A%20x%26y')
  })
})

describe('studentSlipMessage', () => {
  it('puts the parent login first, then the student login', () => {
    expect(
      studentSlipMessage({
        schoolName: 'City School',
        className: 'Grade 7B',
        appUrl: 'https://classboard.example',
        student: { fullName: 'Ali Khan', login: 'ali.7b@city', temporaryPassword: 'Stu123' },
        guardian: { login: 'ali.7b.parent@city', temporaryPassword: 'Par456' },
      }),
    ).toBe(
      [
        'City School – ClassBoard logins for Ali Khan (Grade 7B)',
        'Open: https://classboard.example/login',
        '',
        'Parent login: ali.7b.parent@city',
        'Parent temporary password: Par456',
        '',
        'Student login: ali.7b@city',
        'Student temporary password: Stu123',
        '',
        'You will be asked to set a new password.',
      ].join('\n'),
    )
  })
})
