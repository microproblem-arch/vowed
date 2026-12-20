import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

export interface CustomerInput {
  email: string;
  fullName: string;
}

interface Profile {
  user_id: string;
  role: string;
  full_name: string;
  created_at: string;
}

type ProvisionResult = { status: number; body: Record<string, unknown> };

export function failure(status: number, code: string, message: string): ProvisionResult {
  return { status, body: { code, message } };
}

function requiresReview(userId: string): ProvisionResult {
  console.error('Customer provisioning requires review', { request_id: userId });
  return {
    status: 500,
    body: {
      code: 'PROVISIONING_REVIEW_REQUIRED',
      message: 'Customer provisioning could not be confirmed. Review the request before retrying.',
      request_id: userId,
    },
  };
}

export async function provisionCustomer(
  client: SupabaseClient,
  customer: CustomerInput,
  userId: string,
): Promise<ProvisionResult> {
  try {
    const { data, error } = await client.auth.admin.createUser({
      id: userId,
      email: customer.email,
    });
    let user = data.user;

    if (error) {
      if (error.code === 'email_exists' || error.code === 'user_already_exists') {
        return failure(409, 'EMAIL_EXISTS', 'An account already uses this email address.');
      }
      if (error.code === 'validation_failed' || error.code === 'email_address_invalid') {
        return failure(400, 'INVALID_CUSTOMER', 'Enter a valid customer email address.');
      }

      // A lost response from Auth can still leave an identity with this request's ID.
      const recovered = await client.auth.admin.getUserById(userId);
      if (recovered.error?.code === 'user_not_found') {
        return failure(502, 'AUTH_CREATE_FAILED', 'The customer account could not be created.');
      }
      user = recovered.data.user;
    }

    if (user?.id !== userId || user.email !== customer.email) {
      return requiresReview(userId);
    }

    const inserted = await client
      .from('mst_profile')
      .insert({
        user_id: userId,
        full_name: customer.fullName,
        role: 'COUPLE',
      })
      .select('user_id, full_name, role, created_at')
      .single<Profile>();
    let profile = inserted.data;

    if (inserted.error || !profile) {
      // Confirm the profile is absent before deleting the new identity. The insert may have committed.
      const existing = await client
        .from('mst_profile')
        .select('user_id, full_name, role, created_at')
        .eq('user_id', userId)
        .maybeSingle<Profile>();

      if (existing.error) {
        return requiresReview(userId);
      }
      if (!existing.data) {
        const cleanup = await client.auth.admin.deleteUser(userId);
        if (cleanup.error && cleanup.error.code !== 'user_not_found') {
          return requiresReview(userId);
        }
        return failure(
          502,
          'PROFILE_CREATE_FAILED',
          'The customer profile could not be saved. The new account was removed.',
        );
      }
      profile = existing.data;
    }

    if (profile.role !== 'COUPLE' || profile.full_name !== customer.fullName) {
      return requiresReview(userId);
    }

    let invitationStatus = 'pending';
    try {
      const invitation = await client.auth.admin.inviteUserByEmail(customer.email);
      if (!invitation.error && invitation.data.user?.id === userId) {
        invitationStatus = 'invited';
      }
    } catch {
      // Keep the valid customer account when email delivery cannot be confirmed.
    }

    return {
      status: 201,
      body: {
        user_id: profile.user_id,
        email: customer.email,
        full_name: profile.full_name,
        created_at: profile.created_at,
        invitation_status: invitationStatus,
      },
    };
  } catch {
    return requiresReview(userId);
  }
}
