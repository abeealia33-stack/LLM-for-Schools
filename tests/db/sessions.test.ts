import { afterAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, cleanupTestData, createTestUser, signInAs } from './helpers'

afterAll(cleanupTestData)

describe('admin_revoke_sessions', () => {
  it("revokes a user's sessions so their refresh token stops working", async () => {
    const user = await createTestUser()
    const client = await signInAs(user)

    const { error } = await adminClient().rpc('admin_revoke_sessions', { p_user: user.id })
    expect(error).toBeNull()

    const refreshed = await client.auth.refreshSession()
    expect(refreshed.error).not.toBeNull()
  })

  it('cannot be called by signed-in users or anonymous visitors', async () => {
    const victim = await createTestUser()
    const attacker = await signInAs(await createTestUser())

    expect((await attacker.rpc('admin_revoke_sessions', { p_user: victim.id })).error).not.toBeNull()
    expect((await anonClient().rpc('admin_revoke_sessions', { p_user: victim.id })).error).not.toBeNull()
  })
})

describe('school-logos bucket', () => {
  it('exists, is public, and limits size and type', async () => {
    const { data, error } = await adminClient().storage.getBucket('school-logos')
    expect(error).toBeNull()
    expect(data).toMatchObject({
      public: true,
      file_size_limit: 1048576,
      allowed_mime_types: ['image/png', 'image/jpeg', 'image/webp'],
    })
  })
})
