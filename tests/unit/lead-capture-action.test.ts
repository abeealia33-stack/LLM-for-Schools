import { describe, expect, it } from 'vitest'
import { hashIp } from '@/lib/leads/ip'

describe('hashIp', () => {
  it('gives the same hash for the same address', () => {
    expect(hashIp('203.0.113.4')).toBe(hashIp('203.0.113.4'))
  })

  it('gives different hashes for different addresses', () => {
    expect(hashIp('203.0.113.4')).not.toBe(hashIp('203.0.113.5'))
  })

  it('never returns the address itself', () => {
    expect(hashIp('203.0.113.4')).not.toContain('203.0.113.4')
  })

  it('takes the first address from a forwarded chain', () => {
    expect(hashIp('203.0.113.4, 70.41.3.18, 150.172.238.178')).toBe(hashIp('203.0.113.4'))
  })

  it('returns null when there is no address to hash', () => {
    expect(hashIp(null)).toBeNull()
    expect(hashIp('')).toBeNull()
  })
})
