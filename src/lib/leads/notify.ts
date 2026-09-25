import 'server-only'

/**
 * SA-09 wants an email for every new lead. This app sends no mail at all today — no
 * provider, no key, no verified sending domain — so this is the seam where that goes.
 * The unseen badge on /platform is the half of SA-09 that ships now.
 *
 * Deliberately never throws: a lead is captured whether or not anyone can be told of it.
 */
export async function notifyNewLead(lead: { id: string; schoolName: string }): Promise<void> {
  console.info(`[leads] new lead ${lead.id} from ${lead.schoolName} — no mailer configured`)
}
