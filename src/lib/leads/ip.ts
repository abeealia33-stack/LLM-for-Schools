import { createHash } from 'node:crypto'

/**
 * Hashes the submitter's address so the raw IP is never stored. This is a throttling key,
 * not a security boundary: IPv4 is low-entropy enough that the hash is reversible by brute
 * force. It is never displayed, never exported, and never joined to anything.
 *
 * x-forwarded-for is a chain, "client, proxy1, proxy2"; the client is the first entry.
 */
export function hashIp(forwardedFor: string | null): string | null {
  const first = forwardedFor?.split(',')[0]?.trim()
  if (!first) return null
  return createHash('sha256').update(first).digest('hex')
}
