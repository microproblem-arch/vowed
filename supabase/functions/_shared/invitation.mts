import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

export type InvitationOutcome = 'SENT' | 'FAILED' | 'PENDING';

/**
 * Asks Auth to email the invitation and saves the outcome on the profile, which must be PENDING.
 * SENT means that Auth accepted the email for sending, not that it arrived.
 */
export async function sendInvitation(
  client: SupabaseClient,
  userId: string,
  email: string,
): Promise<InvitationOutcome> {
  const outcome = await requestInvitation(client, userId, email);
  if (outcome === 'PENDING') {
    return outcome;
  }

  const changes =
    outcome === 'SENT'
      ? { invitation_status: outcome, invitation_sent_at: new Date().toISOString() }
      : { invitation_status: outcome };
  const { error } = await client
    .from('mst_profile')
    .update(changes)
    .eq('user_id', userId)
    // The customer may have activated the account in the meantime.
    .eq('invitation_status', 'PENDING');
  if (error) {
    console.error('Invitation outcome was not saved', { user_id: userId, outcome });
    return 'PENDING';
  }
  return outcome;
}

async function requestInvitation(
  client: SupabaseClient,
  userId: string,
  email: string,
): Promise<InvitationOutcome> {
  try {
    const { data, error } = await client.auth.admin.inviteUserByEmail(email);
    if (!error) {
      if (data.user.id === userId) {
        return 'SENT';
      }
      await removeStrayIdentity(client, data.user.id);
      return 'PENDING';
    }
    // Auth answers 500 when the mail server refuses the email. With no status, or a gateway error such as
    // 504, Auth's answer was lost and the email may have been sent.
    const answerWasLost = !error.status || error.status > 500;
    return answerWasLost ? 'PENDING' : 'FAILED';
  } catch {
    return 'PENDING';
  }
}

/**
 * Auth creates a user when the email has none, which happens if the customer was deleted just before
 * sending. Without a profile that login is useless and blocks the email address, so it is removed.
 */
async function removeStrayIdentity(client: SupabaseClient, strayId: string): Promise<void> {
  const profile = await client
    .from('mst_profile')
    .select('user_id')
    .eq('user_id', strayId)
    .maybeSingle();
  const { error } =
    profile.error || profile.data
      ? { error: profile.error }
      : await client.auth.admin.deleteUser(strayId);
  if (error) {
    console.error('A login without a customer needs review', { user_id: strayId });
  }
}
