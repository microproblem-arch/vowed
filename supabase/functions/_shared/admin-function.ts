import { failure, type Result } from './result.mts';
import { serveSignedIn, type SignedInRequest } from './signed-in-function.ts';

/** Serves POST requests from signed-in Admins and refuses everyone else before the handler runs. */
export function serveAdmins(handle: (request: SignedInRequest) => Promise<Result>): void {
  serveSignedIn('Customer management is unavailable.', async (request) => {
    const { error } = await request.caller.rpc('require_customer_admin');
    if (error?.code === '42501') {
      return failure(403, 'FORBIDDEN', 'Administrator access is required.');
    }
    if (error) {
      return failure(500, 'SERVER_ERROR', 'Unable to verify administrator access.');
    }
    return handle(request);
  });
}
