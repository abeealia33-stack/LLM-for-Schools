'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireSuperAdmin } from '@/lib/auth/guards'
import { createAdminClient } from '@/lib/supabase/admin'
import { markDemoRequestContacted } from '@/lib/marketing/demo-requests'

export async function markDemoRequestContactedAction(id: string): Promise<void> {
  await requireSuperAdmin()
  await markDemoRequestContacted(createAdminClient(), z.uuid().parse(id))
  revalidatePath('/platform')
}
