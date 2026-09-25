import { describe, expect, it } from 'vitest'
import { contactLinks } from '@/components/platform/contact-buttons'

describe('contactLinks', () => {
  it('builds a dialable tel link with the spaces stripped', () => {
    expect(contactLinks({ phone: '0300 123-4567', email: null, schoolName: 'S' }).tel).toBe('tel:03001234567')
  })

  it('builds a mailto link', () => {
    const links = contactLinks({ phone: null, email: 'hina@example.edu', schoolName: 'S' })
    expect(links.mailto).toBe('mailto:hina@example.edu')
  })

  it('builds a WhatsApp link with a greeting naming the school', () => {
    const { whatsapp } = contactLinks({ phone: '+92 300 1234567', email: null, schoolName: 'City School' })
    expect(whatsapp).toContain('wa.me/923001234567')
    expect(decodeURIComponent(whatsapp!)).toContain('City School')
  })

  it('offers nothing it cannot build', () => {
    const links = contactLinks({ phone: null, email: null, schoolName: 'S' })
    expect(links).toEqual({ tel: null, mailto: null, whatsapp: null })
  })
})
