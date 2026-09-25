import { z } from 'zod'
import { optionalText } from '@/lib/platform/validation'
import { LEAD_STAGES, LOST_REASONS } from './stages'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SOURCES = ['demo', 'contact'] as const
const ROLES = ['principal', 'owner', 'admin', 'other'] as const

const optionalEnum = <T extends readonly [string, ...string[]]>(values: T, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || (values as readonly string[]).includes(v), message)
    .transform((v) => (v === '' ? null : (v as T[number])))

/** Blank means "not given"; anything else must be a whole, plausible number of students. */
const optionalCount = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d+$/.test(v), 'Enter a number of students')
  .transform((v) => (v === '' ? null : Number(v)))
  .refine((v) => v === null || (v >= 1 && v <= 100000), 'Enter a number between 1 and 100000')

export const leadCaptureSchema = z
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
    role: optionalEnum(ROLES, 'Choose a role from the list'),
    studentCount: optionalCount,
    // Hidden field: real people leave it empty, bots fill it in
    website: z.string().max(200),
  })
  .refine((d) => d.email !== null || d.phone !== null, {
    message: 'Enter an email or a phone number',
    path: ['email'],
  })

export type LeadCaptureInput = z.infer<typeof leadCaptureSchema>

export const moveSchema = z
  .object({
    to: z.enum(LEAD_STAGES),
    demoAt: z.string().trim().optional().default(''),
    lostReason: z.string().trim().optional().default(''),
    lostNote: z.string().trim().max(500, 'Use at most 500 characters').optional().default(''),
  })
  .superRefine((d, ctx) => {
    if (d.to === 'demo_scheduled' && d.demoAt === '') {
      ctx.addIssue({ code: 'custom', path: ['demoAt'], message: 'Enter the demo date and time' })
    }
    if (d.to === 'lost' && !(LOST_REASONS as readonly string[]).includes(d.lostReason)) {
      ctx.addIssue({ code: 'custom', path: ['lostReason'], message: 'Choose why this lead was lost' })
    }
    if (d.to === 'lost' && d.lostReason === 'other' && d.lostNote === '') {
      ctx.addIssue({ code: 'custom', path: ['lostNote'], message: 'Say what happened' })
    }
  })

export type MoveInput = z.infer<typeof moveSchema>

export const leadEditSchema = z.object({
  schoolName: z.string().trim().min(1, 'Enter the school name').max(120),
  contactName: z.string().trim().min(1, 'Enter the contact name').max(120),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === '' || EMAIL.test(v), 'Enter a valid email')
    .transform((v) => (v === '' ? null : v)),
  phone: optionalText(30),
  city: optionalText(80),
  role: optionalEnum(ROLES, 'Choose a role from the list'),
  studentCount: optionalCount,
})

export type LeadEditInput = z.infer<typeof leadEditSchema>

export const noteSchema = z.object({
  body: z.string().trim().min(1, 'Write a note first').max(2000, 'Use at most 2000 characters'),
})

export const followUpSchema = z.object({
  // Clearing the date is how you drop a follow-up, so blank is allowed.
  date: z
    .string()
    .trim()
    .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Enter a valid date')
    .transform((v) => (v === '' ? null : v)),
})

const text = (fd: FormData, key: string) => String(fd.get(key) ?? '')

export function leadCaptureFromForm(fd: FormData): unknown {
  return {
    schoolName: text(fd, 'schoolName'),
    contactName: text(fd, 'contactName'),
    email: text(fd, 'email'),
    phone: text(fd, 'phone'),
    city: text(fd, 'city'),
    message: text(fd, 'message'),
    role: text(fd, 'role'),
    studentCount: text(fd, 'studentCount'),
    website: text(fd, 'website'),
  }
}

export function moveFromForm(fd: FormData): unknown {
  return {
    to: text(fd, 'to'),
    demoAt: text(fd, 'demoAt'),
    lostReason: text(fd, 'lostReason'),
    lostNote: text(fd, 'lostNote'),
  }
}

export function leadEditFromForm(fd: FormData): unknown {
  return {
    schoolName: text(fd, 'schoolName'),
    contactName: text(fd, 'contactName'),
    email: text(fd, 'email'),
    phone: text(fd, 'phone'),
    city: text(fd, 'city'),
    role: text(fd, 'role'),
    studentCount: text(fd, 'studentCount'),
  }
}

export type LeadFilters = {
  view: 'board' | 'table'
  q: string
  stage: (typeof LEAD_STAGES)[number] | null
  city: string
  source: (typeof SOURCES)[number] | null
  from: string | null
  to: string | null
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const oneOf = <T extends readonly string[]>(values: T, v?: string) =>
  v && (values as readonly string[]).includes(v) ? (v as T[number]) : null

/**
 * Filters come from the URL, so a stale or hand-edited link must still render a page.
 * Anything unrecognised is dropped rather than raised.
 */
export function parseLeadFilters(params: Record<string, string | string[] | undefined>): LeadFilters {
  const one = (key: string) => {
    const v = params[key]
    return (Array.isArray(v) ? v[0] : v)?.trim() ?? ''
  }
  const date = (key: string) => (DATE.test(one(key)) ? one(key) : null)

  let from = date('from')
  let to = date('to')
  if (from && to && from > to) [from, to] = [to, from]

  return {
    view: one('view') === 'table' ? 'table' : 'board',
    q: one('q'),
    stage: oneOf(LEAD_STAGES, one('stage')),
    city: one('city'),
    source: oneOf(SOURCES, one('source')),
    from,
    to,
  }
}
