import { z } from 'zod'
import { optionalText } from '@/lib/platform/validation'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const demoRequestSchema = z
  .object({
    schoolName: z.string().trim().min(1, 'Enter the school name').max(120, 'Use at most 120 characters'),
    contactName: z.string().trim().min(1, 'Enter your name').max(120, 'Use at most 120 characters'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .refine((v) => v === '' || EMAIL.test(v), 'Enter a valid email')
      .transform((v) => (v === '' ? null : v)),
    phone: optionalText(30),
    city: optionalText(80),
    message: z.string().trim().max(1000, 'Use at most 1000 characters').transform((v) => (v === '' ? null : v)),
    // Hidden field: real people leave it empty, bots fill it in
    website: z.string().max(200),
  })
  .refine((d) => d.email !== null || d.phone !== null, {
    message: 'Enter an email or a phone number',
    path: ['email'],
  })

export type DemoRequestInput = z.infer<typeof demoRequestSchema>

const text = (fd: FormData, key: string) => String(fd.get(key) ?? '')

export function demoRequestFromForm(fd: FormData): unknown {
  return {
    schoolName: text(fd, 'schoolName'),
    contactName: text(fd, 'contactName'),
    email: text(fd, 'email'),
    phone: text(fd, 'phone'),
    city: text(fd, 'city'),
    message: text(fd, 'message'),
    website: text(fd, 'website'),
  }
}
