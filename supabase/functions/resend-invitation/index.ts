import { serveAdmins } from '../_shared/admin-function.ts';
import { sendInvitation } from '../_shared/invitation.mts';
import { failure } from '../_shared/result.mts';

serveAdmins(async ({ input, caller, trusted }) => {
  const customerId = (input as { customer_id?: unknown } | null)?.customer_id;
  if (typeof customerId !== 'string') {
    return failure(400, 'INVALID_CUSTOMER', 'Provide a customer ID.');
  }

  // Checks that the customer may be invited again, and records the attempt before anything is sent.
  const {
    data: email,
    error,
    status,
  } = await caller.rpc('start_invitation_resend', {
    customer_id: customerId,
  });
  if (error?.code.startsWith('PT')) {
    return failure(status, error.details, error.message);
  }
  if (error?.code === '22P02') {
    return failure(400, 'INVALID_CUSTOMER', 'Provide a customer ID.');
  }
  if (error) {
    return failure(500, 'SERVER_ERROR', 'The invitation could not be started.');
  }

  return {
    status: 200,
    body: { invitation_status: await sendInvitation(trusted, customerId, email) },
  };
});
