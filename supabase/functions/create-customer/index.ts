import { serveAdmins } from '../_shared/admin-function.ts';
import { failure } from '../_shared/result.mts';
import { type CustomerInput, provisionCustomer } from './provision-customer.mts';

function readCustomer(input: unknown): CustomerInput | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return null;
  }
  const fields = input as Record<string, unknown>;
  if (
    Object.keys(fields).length !== 2 ||
    typeof fields.email !== 'string' ||
    typeof fields.full_name !== 'string'
  ) {
    return null;
  }

  const email = fields.email.trim().toLowerCase();
  const fullName = fields.full_name.trim();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !fullName ||
    Array.from(fullName).length > 120 ||
    fullName.includes('\0')
  ) {
    return null;
  }
  return { email, fullName };
}

serveAdmins(async ({ input, trusted }) => {
  const customer = readCustomer(input);
  if (!customer) {
    return failure(
      400,
      'INVALID_CUSTOMER',
      'Provide a valid email and a full name of 1 to 120 characters.',
    );
  }
  return provisionCustomer(trusted, customer, crypto.randomUUID());
});
