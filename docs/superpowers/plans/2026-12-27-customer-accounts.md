# Customer Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A customer can create an account with a code by email and recover a forgotten password, without weakening Admin accounts, invitations or existing customers.

**Architecture:** Supabase Auth sends and checks the codes. PostgreSQL decides who gets a profile and refuses ended sessions. One Angular page handles both registration and recovery, and keeps the new session in memory until the password is saved.

**Tech Stack:** Supabase Auth and PostgreSQL 17, Angular 22 with signals, Vitest, Node test runner, Cloudflare Turnstile. No new package.

**Spec:** [Customer onboarding design](../specs/2026-12-27-customer-onboarding-design.md), sections 3, 8, 11 and 12.

**Status: approved on 27 December 2026, with the [decisions](#decisions) at the end.** Task 1 is released to staging and [accepted](../../../ACCEPTANCE_CHECKLIST.md#ended-sessions-and-admin-access) on 30 December 2026. Tasks 2 to 7 are built locally only. Tasks 2 to 5 are accepted as verified locally.

## Security findings

Tested on 27 December 2026 on the local stack (Auth v2.200.0) with temporary accounts, which are deleted.

| #   | Finding                                                                                                                                                                                | Exists on staging now?                                             | Severity | Fixed in                                                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| S1  | After an Admin logs out or is deactivated, their old access token still works in the Admin functions, for up to an hour. Row policies check the account, but the functions bypass them | Yes, same database code                                            | High     | Task 1                                                                                                                             |
| S2  | Anyone can ask Auth to email a login code to an existing account, although sign-up is off. Someone who can read an Admin's inbox gets full Admin access without the password           | Very likely. It is standard Auth behaviour and was not tried there | High     | Task 1                                                                                                                             |
| S3  | After a password change, Auth ends the other sessions, but their tokens still read bookings for up to an hour. Recovery would not lock out an intruder at once                         | Yes                                                                | Medium   | Task 1                                                                                                                             |
| S4  | While sign-up is off, asking for a code answers differently for known and unknown emails, so accounts can be discovered                                                                | Very likely                                                        | Low      | Partly. The first answer is the same when sign-up is on, but Auth [still reveals some](../../../supabase/README.md#codes-by-email) |
| S5  | The standard Auth emails contain a login link. Email scanners can use it up, and it opens without the page's checks                                                                    | Yes, except the invitation                                         | Medium   | Task 3                                                                                                                             |

S1 and S2 need a stolen token or access to the inbox, so this is not an open door. **They do not depend on registration, so Task 1 should be released first, on its own.**

## Added with the approval

These apply to Tasks 2 to 7:

- Verify that registration cannot be completed by calling the RPC or Auth API directly (Tasks 2 and 7).
- Test account takeover before registration, interrupted onboarding, simultaneous registration, stale sessions, and invited customers (Task 7).
- A session that the page keeps in memory is not a security boundary. The database must refuse whatever the page would not do, such as booking before the account is finished (Tasks 2 and 4).
- **Decided on 30 December 2026:** customers may log in with their password or a code. Admins need their password, and an authenticator app before production.
- Verify the security check and the rate limits on the server, by calling Auth without the page (Task 6).
- Document that switching sign-up off prevents new accounts only. **Existing accounts can still log in with a code.**
- **Follow-up, Task 4:** an ended session shows empty lists. The app must notice it and send the person to log in.
- **Follow-up, before production:** signed photo links outlive a session, and a couple's token can make view links that last for years. Make the links in an Edge Function with a fixed lifetime, and remove the policy that lets couples sign their own.
- **Follow-up, with the authenticator app:** a session from an email code can set a new password, and the login with it is an Admin login. The second factor must also be required for changing an Admin's password or factors.
- **Done in Task 2:** `anon` and `authenticated` have no more rights on the sequence `aud_activity_log_id_seq`.
- An authenticator app for Admins is **required before production,** enforced in the database, with safe enrolment and recovery. It is a separate task with its own plan.

## Global Constraints

- The code comes first, then the password. The page never accepts a code that it did not request itself.
- Registration can only create the role `COUPLE`. It never changes an existing profile.
- "Do not rely solely on frontend restrictions for authentication security."
- Public sign-up stays **off** on staging and in production until it is approved separately. It is the last step and the emergency switch.
- Never log codes, tokens, passwords or email addresses. Never put them in a URL.
- Guests keep joining by name, without an account. Invitations by an Admin keep working.
- Passwords: at least 10 characters with a letter and a number, at most 72 bytes.
- Never edit an existing migration. New files sort after `20261227160000`. Forward migrations only. No `supabase db reset` and no `supabase config push`.
- Work on a new local branch `vowed-accounts`, created from `vowed-packages-and-options`. Do not push, merge or deploy without approval. `dev`, `main`, production and the tag `stage-1-core-accepted` stay unchanged.
- Not in this part: the `/book` pages, booking emails, Google sign-in, changing the email address in the app.

## Review Focus

1. **Someone registers another person's email first,** by the API and with their own password. The owner then registers, and the first password must not work (Task 7).
2. **The network fails after the password is saved but before the profile exists.** Trying again must finish the account (Tasks 2, 4 and 5).
3. **Someone is already logged in** and opens the registration or reset page. The other account must not be changed (Task 5).
4. **An invited customer registers instead of using the invitation.** Same account, name and bookings, and the old invitation cannot take it over (Task 7).
5. **An Admin uses the reset page.** The password changes, but Admin access starts only after logging in with it (Tasks 1 and 5).

## Files

| File                                                        | Responsibility                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `supabase/migrations/<timestamp>_end_sessions_at_once.sql`  | S1 to S3                                                                       |
| `supabase/migrations/<timestamp>_customer_registration.sql` | `complete_registration`, and a verified email for bookings                     |
| `supabase/templates/code.html`                              | One email design for the three code emails                                     |
| `src/app/core/auth/password-rules.ts`                       | Password rules, moved from the activation page                                 |
| `src/app/core/auth/account-code.service.ts`                 | Requests and checks codes, and finishes the account. Keeps `AuthService` small |
| `src/app/features/auth/account-code.component.*`            | The page for `/register` and `/reset-password`                                 |
| `src/app/shared/ui/human-check.component.ts`                | Turnstile                                                                      |
| `supabase/tests/registration.integration.test.mjs`          | Attack and registration scenarios against real Auth                            |

---

### Task 1: End sessions at once, and protect Admin access

**Files:** create `<timestamp>_end_sessions_at_once.sql`. Test in `profiles` and `customers`. Update `supabase/README.md`.

**Built as planned, with these differences:** the tests are in their own file, `sessions.integration.test.mjs`. They call all 27 Admin functions with each kind of token. The session is found by its ID instead of text, and its own end (`not_after`) counts. `submit_booking_request` asks after the lock, so a deactivated customer still gets `CUSTOMER_DEACTIVATED`.

**Interfaces:** `is_account_active()`, `is_admin()` and `require_customer_admin()` keep their names, results and grants. Every later task relies on `is_account_active()` being false for an ended session.

- [x] **Step 1: Write the failing tests.** Use the raw access token in an `Authorization` header, because the client library drops an ended session itself.

| Test                                                                                                                                             | Expect                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Admin signs out everywhere, then uses the old token for `list_customers`                                                                         | `42501`                   |
| Admin is banned, then uses the old token for `list_customers`                                                                                    | `42501`                   |
| Admin session from an email code calls `list_customers`, reads `cfg_package`, and calls the function `create-customer`                           | `42501`, no rows, `403`   |
| Admin logs in with a password and refreshes the session                                                                                          | Still allowed             |
| Couple changes the password in one session. The token of the other one reads the profile and calls `list_own_bookings`, `submit_booking_request` | No rows, no rows, refused |
| Couple session from an email code reads its own bookings                                                                                         | Allowed                   |

Get a code without sending an email with `admin.generateLink({ type: 'magiclink', email })` and its `email_otp`.

- [x] **Step 2: Run them.** `node --test supabase/tests/profiles.integration.test.mjs`. Expected: the first three and the fifth fail, because access is still allowed.
- [x] **Step 3: Write the migration.**

```sql
create or replace function public.is_account_active()
returns boolean language sql stable security definer set search_path = ''
as $$
    select exists (
        select 1
        from auth.users as auth_user
        join auth.sessions as session on session.user_id = auth_user.id
        where auth_user.id = (select auth.uid())
            and session.id::text = (select auth.jwt()) ->> 'session_id'
            and coalesce(auth_user.banned_until <= now(), true)
    );
$$;

-- A code by email proves access to the inbox only, so Admin access also needs the password.
create or replace function public.is_admin()
returns boolean language sql stable set search_path = ''
as $$
    select public.is_account_active()
        and coalesce((select auth.jwt()) -> 'amr' @> '[{"method": "password"}]', false)
        and exists (
            select 1 from public.mst_profile as profile
            where profile.user_id = (select auth.uid()) and profile.role = 'ADMIN'
        );
$$;
```

`require_customer_admin()` keeps its message and error code, and only asks `is_admin()`. The policy "Admins can manage packages" uses `is_admin()` instead of its own query. `submit_booking_request` raises `42501` when `is_account_active()` is false. Do not put that check in `lock_customer_for_booking`, because Admins use it for customers.

- [x] **Step 4: Run all nine database suites.** Every Admin function depends on this change. Expected: all pass.
- [x] **Step 5: Compare the speed** of `list_customers` and a 100-row `list_booking_requests` before and after with `explain analyze`. Expected: no per-row call of `is_admin`.
- [x] **Step 6: Commit** `fix(auth): end sessions at once and require a password for Admin access`.

**Stop here for the separate release,** as approved in [decision 1](#decisions).

### Task 2: Create the profile after registration

**Files:** create `<timestamp>_customer_registration.sql` and `registration.integration.test.mjs`. Modify `provision-customer.mts`, `customer.service.ts`, `customer-feedback.ts` and their tests. Update `supabase/README.md` and `DATABASE_DESIGN.md`.

**Built as planned, locally only, with these additions:** the refusal `EMAIL_NOT_VERIFIED` has its own message on the booking page. `anon` and `authenticated` lost their rights on `aud_activity_log_id_seq`. Signed-in users can already read all columns of their own profile, so they can also read `self_registered`. The database cannot check that a password was chosen. See [Registration](../../../supabase/README.md#registration).

**Interfaces:**

- Produces `complete_registration(new_full_name text) returns void`, for `authenticated` only.
- Produces `mst_profile.self_registered boolean not null default false`, returned as the last column of `vw_customer`.
- `submit_booking_request` keeps its signature and refuses an unverified email with `PT409`, detail `EMAIL_NOT_VERIFIED`.

Rules of `complete_registration`, in this order:

1. No active session: `42501`.
2. Email not confirmed in `auth.users`: `PT409`, detail `EMAIL_NOT_VERIFIED`.
3. A profile exists: return without changing anything, so it can be repeated.
4. Name not 1 to 120 characters after trimming: `22023`. Same trimming as `update_customer`.
5. Insert the session's user with role `COUPLE`, `ACTIVATED`, `activated_at = now()` and `self_registered = true`. Two calls at once must give one profile and no error.

- [x] **Step 1: Write the failing tests:** each rule above; metadata with `role: ADMIN` still gives `COUPLE`; an Admin and an invited customer keep role and name; two simultaneous calls; visitors and the server key are refused; an account without a profile cannot send a booking; browser clients still cannot insert into `mst_profile`.
- [x] **Step 2: Run them.** Expected: they fail because the function does not exist.
- [x] **Step 3: Write the migration.** Grant nothing on the new column to browser clients.
- [x] **Step 4: Show it to Admins.** The customer pages say "Registered on the website" instead of the invitation status when `selfRegistered` is true. `EMAIL_EXISTS` in `create-customer` says: "An account already uses this email address. If the customer is not in the list, ask them to finish registering on the website."
- [x] **Step 5: Run** the registration, customers and bookings suites and the customer page tests. Expected: all pass. Commit `feat(auth): create a customer profile after registration`.

### Task 3: Auth settings and code emails

**Files:** `supabase/config.jsonc`, `supabase/templates/code.html`, `profiles.integration.test.mjs`, `supabase/README.md`.

**Built as planned, locally only, with these differences:** the tests are in `registration.integration.test.mjs`. The first attack scenarios of Task 7 are there already: a password planted before, during and at the same moment as the owner's registration, and before a recovery. **They must pass on staging before hosted sign-up is approved.**

- [x] **Step 1: Back up the local database,** because the local stack must restart to read its configuration.
- [x] **Step 2: Change the local settings.**

| Setting                                            | Value                  | Reason                                          |
| -------------------------------------------------- | ---------------------- | ----------------------------------------------- |
| `enable_confirmations`                             | `true`                 | Must be on before sign-up                       |
| `enable_signup`                                    | `true`, **local only** | For the tests                                   |
| `otp_length`                                       | `8`                    | As on staging                                   |
| `secure_password_change`                           | `true`                 | An old stolen session cannot set a new password |
| `max_frequency`                                    | `60s`                  | One email a minute for each address             |
| Templates `confirmation`, `magic_link`, `recovery` | `code.html`            | Auth picks one by the state of the account      |

`otp_expiry` stays at one hour, because invitations use the same value.

- [x] **Step 3: Write `code.html`** in the design of `invite.html`. Subject: `Your Vowed code`. It shows `{{ .Token }}` and "If you did not ask for this, ignore this email. Never give this code to anyone, also not to Vowed." It contains no `ConfirmationURL` and no `TokenHash`.
- [x] **Step 4: Test through Mailpit** that all three emails contain an 8-digit code and no link to `/auth/v1/verify`. Change the test "local Auth rejects public registration": an unverified sign-up gets no session, no profile and no access.
- [x] **Step 5: Run** the profiles, customers and registration suites. Invitations and activation must still pass. Commit `feat(auth): send codes instead of login links`.

### Task 4: Codes and passwords in the app

**Files:** create `password-rules.ts` and `account-code.service.ts` with specs. Modify `auth.service.ts`, `activate-account.component.ts`, `portal-access.guard.ts`, `login.component.ts`, the demo sign-in service and their specs.

**Interfaces:**

```ts
// password-rules.ts: moved without changes from the activation page, which then imports them.
export const MINIMUM_PASSWORD_LENGTH = 10;
export const MAXIMUM_PASSWORD_BYTES = 72;
export const passwordValidator: ValidatorFn;
export const matchingPasswordsValidator: ValidatorFn;
export function passwordMessage(errors: ValidationErrors | null): string;

// account-code.service.ts
export type CodePurpose = 'login' | 'register' | 'recover';
export type RegistrationStatus = 'open' | 'closed' | 'unavailable';
export type CodeRequest = 'sent' | 'wait' | 'closed' | 'unavailable';
export type CodeCheck =
  | { status: 'choose-password'; needsName: boolean }
  | { status: 'signed-in' | 'use-login' | 'wrong-code' | 'deactivated' | 'wait' | 'unavailable' };
export type FinishResult = 'signed-in' | 'use-login' | 'weak-password' | 'same-password'
  | 'too-long' | 'invalid-name' | 'start-again' | 'unavailable';

registrationStatus(): Promise<RegistrationStatus>;
requestCode(purpose: CodePurpose, email: string, humanToken?: string): Promise<CodeRequest>;
checkCode(code: string): Promise<CodeCheck>;
finish(password: string, fullName?: string): Promise<FinishResult>;
completeName(fullName: string): Promise<'saved' | 'invalid-name' | 'not-allowed' | 'unavailable'>;
reset(): void; // on leaving the page: forgets the email and code, and ends an unused session

// auth.service.ts: ReadyAuthState gets { status: 'no-profile' }, when the profile query returns no row.
// 'denied' stays for an unknown role.
```

Rules:

- `registrationStatus` reads `/auth/v1/settings`. It is `open` only when `disable_signup` and `mailer_autoconfirm` are both false.
- `requestCode('login')` calls `resetPasswordForEmail`, since Task 6. A login code would cancel the link of an invited customer. It continues like `register` after the code. An answer of Auth that shows whether the address has an account becomes `sent`. Every address can ask once a minute, and otherwise gets `wait`.
- `requestCode('register')` first checks that registration is open, because a closed one answers differently for known addresses. It calls `signInWithOtp` with `shouldCreateUser: true`. `requestCode('recover')` calls `resetPasswordForEmail`. It remembers the purpose and email only after Auth accepted the request. `checkCode` without them returns `unavailable`.
- The session stays in the existing in-memory client until `finish` succeeds.
- Registration with a profile that has `activated_at`: a couple is signed in without a new password, and an Admin gets `use-login` and the session is ended. Otherwise the password is asked, and the name only when there is no profile.
- Recovery always asks for a new password. An Admin then gets `use-login`, because Task 1 needs a login with the password.
- `finish` remembers that the password was saved, so a retry only repeats `complete_registration`. An ended session gives `start-again`.
- The guard and the login page send `no-profile` to `/register`, where only the name is asked. If the database refuses it, the person is signed out. Task 5 added that page.
- The login page gives the usual "Check your email and password" for `email_not_confirmed`.

- [x] **Step 1: Write failing specs** for every rule, including: no code is checked before a request succeeded; the app session does not change until the end; a failed second step can be repeated.
- [x] **Step 2: Implement, run `npx ng test --watch=false`.** Expected: all pass, and the activation specs pass without changes to their expectations.
- [x] **Step 3: Commit** `feat(auth): request and check account codes`.

### Task 5: Registration and reset pages

**Files:** create `account-code.component.ts`, `.html`, `.scss` and `.spec.ts`. Modify `app.routes.ts`, the login page, `app.routes.spec.ts`.

**Interfaces:** routes `/register`, `/reset-password` and `/login/code`, with route data `purpose: CodePurpose`. The login page links to `/login/code` as "Email me a code". `no-profile` then leads to `/register`. After registration the app opens `/couple/bookings/new`. Part 4 replaces that address. After recovery it opens the portal.

| Step              | Shows                                                                                                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email             | One field. "We will send you a code."                                                                                                                                                   |
| Code              | "If the address is correct, a code is on its way." One field with `autocomplete="one-time-code"` and `inputmode="numeric"`, "Send a new code" after 60 seconds, and "Use another email" |
| Password          | Name if needed, password twice, show passwords                                                                                                                                          |
| Closed            | "Registration is not open yet. Ask us on WhatsApp." with the link, if a number is saved                                                                                                 |
| Already logged in | The name of the account, "Go to my portal", and "Use another account". Nobody is logged out before the last step                                                                        |

- The answer after the email step is the same for known and unknown addresses.
- Leaving the page forgets the email, code and session. A reload starts again.
- Focus moves to the heading of each new step, and errors are announced.
- The login page gets "Forgot your password?", and "Create an account" only while registration is open. The demo build shows neither.

Added with the approval of Task 5:

- **Late answers never change the account.** `AccountCodeService` drops the answer of a request whose page was left or that was replaced by a newer one (`superseded`), and ends its session. `AuthService.signIn` now gets its session in memory first, and saves it only if the login is still wanted. `cancelLogin` is called when a login, code or activation page is left.
- **Another login is replaced only after the person agreed to replace exactly that account.** If another account logs in halfway, the page asks again, and then continues without a new code.
- **An invited customer can recover while registration is closed.** Auth then refuses a login code without sending an email, so `requestCode('login')` always sends a recovery code. The page for an unusable invitation link offers "Email me a code".
- **Log out** has a label, is at the end of the opened menu on phones, and asks for confirmation.

- [x] **Step 1: Write component specs** for each step, the closed state, a wrong code, a resend, an existing session, an Admin, and the retry after a failed profile.
- [x] **Step 2: Implement** with the shared auth styles and tokens. Text of the code pages stays in `account-code-text.ts` and the template, so part 4 can add Malay.
- [x] **Step 3: Check in Edge** at 320, 390 and 1280 pixels, reading codes from Mailpit: register, log out, log in, recover, continue an interrupted registration, and activate an invited customer while registration is closed. Sending a booking after registering was not repeated in the browser. A database test covers it.
- [x] **Step 4: Commit** `feat(auth): register and reset a password with a code`.

### Task 6: Check for robots

**Files:** create `human-check.component.ts` with a spec. Modify the environments, the login, registration and reset pages, `auth.service.ts`, `config.jsonc`.

**Interfaces:** `environment.turnstileSiteKey: string`. Empty means that nothing is shown or loaded. `signIn(email, password, humanToken?)`.

- [x] **Step 1: Write failing specs:** nothing loads without a key; the token is passed on; a used token is replaced after every failed attempt; a blocked script shows "The security check could not load. Reload the page, or contact us on WhatsApp."
- [x] **Step 2: Implement** with the official script and explicit rendering, only on the pages for login, codes, registration and recovery. Use Cloudflare's published test keys locally, and check a pass and a refusal against local Auth.
- [x] **Step 3: Confirm** that inviting, activating, refreshing a session and guest pages work while the check is on in Auth.
- [x] **Step 4: Commit** `feat(auth): ask for a security check at login and registration`.

**Also in this task: abuse of invitations.** While registration is open, anyone who knows an invited address can cancel its invitation link by asking for a login code. While it is closed, they cannot: Auth refuses the login code, and asking for a recovery code leaves the link working until that code is used. The customer can always activate with a code. Both the security check and the rate limits [cover these requests](../../../supabase/README.md#security-check-and-rate-limits), which makes them harder but not impossible.

The secret key goes only into the Supabase dashboard, never into Cloudflare Pages or the repository. **Deploy the website before switching the check on in Auth,** otherwise nobody can log in.

### Task 7: Attack scenarios, review and documents

- [x] **Step 1: Complete `registration.integration.test.mjs`** with every scenario in "What was tested" of the design, against real local Auth: another person registers first with their own password; registers after the code request; 30 pairs at the same moment; the owner stops after the code; two codes; a used, wrong and expired code; an invited customer registers, and the old invitation is then refused; a deactivated customer; known and unknown emails give the same answer.
- [x] **Step 2: Run everything:** all database suites, the frontend tests, the type check, and the development, staging, production and demo builds.
- [x] **Step 3: Run `/security-review`,** then one independent review of the whole branch. Fix critical and important findings test first.
- [x] **Step 4: Update** `supabase/README.md`, `DATABASE_DESIGN.md`, `DEPLOYMENT_READINESS.md`, `PROJECT_CONTEXT.md`, `README.md`, and add A1 to A10 to `ACCEPTANCE_CHECKLIST.md`. Commit.

**Result of the reviews on 30 December 2026.** One security review and one independent review of the whole branch. Nothing critical. Fixed, with tests:

- A link with login tokens in it logged the visitor in to the sender's account. This was already possible before this plan, but needed an invited account.
- An account could be moved to another person's address if that person clicked Auth's standard email.
- Activation repeated "could not be saved" after a lost answer, although the password was saved.
- Leaving the page in the last moment of a login ended the session that the app had just stored.
- The Admin message about a taken email pointed to a registration page that can be closed, a resend claimed too much, and the keyboard focus was lost after a wrong code.

**Left open, minor:** on the activation page, the focus does not move to the new heading when the page changes.

## Manual acceptance on staging

| #   | Do this                                                                      | Expected                                                |
| --- | ---------------------------------------------------------------------------- | ------------------------------------------------------- |
| A1  | Register with a new email on a phone, switching to the mail app for the code | The account works, and a booking can be sent            |
| A2  | As Admin, open that customer                                                 | "Registered on the website"                             |
| A3  | Enter a wrong code, then ask for a new one and use the old one               | Both refused. The newest works                          |
| A4  | Close the page after the code, then register again with the same email       | It can be finished                                      |
| A5  | Register with the email of an existing customer                              | Logged in to the same account, with the same bookings   |
| A6  | Reset a password while logged in on a second device                          | The second device loses access at the next click        |
| A7  | Reset the Admin password                                                     | It asks to log in, and then the Admin portal works      |
| A8  | Invite a customer as before                                                  | The invitation email and activation still work          |
| A9  | Join an event as a guest                                                     | No account and no security check                        |
| A10 | Switch sign-up off                                                           | Registration shows WhatsApp. Login and reset still work |

## Release and rollback, after separate approval

1. **Release 1, Task 1 only:** backup, migration, the website does not change. Test logging in as Admin at once. Admins who are logged in with a password stay logged in.
2. **Release 2, everything else, with sign-up still off:** backup; count customers who have a password but an unconfirmed email, because confirmations would lock them out; migration; `create-customer`; website; then in the dashboard the three email templates, confirmations, code length, `secure_password_change`, one email a minute, and the security check.
3. **Run the attack scenarios again on staging** with temporary accounts, because the hosted version of Auth can differ.
4. **Switch sign-up on last,** after its own approval. Read `/auth/v1/settings` first: `mailer_autoconfirm` must be false.

To go back, switch sign-up off. If the check locks people out, switch it off in Auth. Keep the database, and correct it with a new migration.

## Decisions

All recommendations are approved. The authenticator app is mandatory before production. Production emails use Resend with a verified Dua Dara subdomain, and staging keeps Gmail for now. Sign-up is on only during approved acceptance tests on staging.

| #   | Question                                              | Recommendation                                                                                                                                           |
| --- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Release Task 1 first, on its own?                     | **Yes.** It fixes weaknesses that staging has today                                                                                                      |
| 2   | Admin access only after logging in with the password? | **Yes.** An authenticator app for Admins is stronger, because whoever reads the inbox can also reset the password. Plan it separately, before production |
| 3   | Build the security check (Turnstile) now?             | **Yes.** It changes the same pages. It needs a free widget in your Cloudflare account                                                                    |
| 4   | Email provider and DNS access for `duadara.com`?      | Resend on a subdomain, as in the design. The personal Gmail account is enough for testing with a few addresses, not for the public                       |
| 5   | Leave sign-up on in staging after the test?           | **No.** Switch it on for A1 to A10, then off until the provider and privacy notice exist                                                                 |
| 6   | Language of these pages?                              | English now, like the login page. Malay comes with part 4                                                                                                |

**Required before the public can register in production:** the email provider, a privacy notice approved by the client, the security check, and the authenticator app for Admins.

## Already tried

- S1, S2 and S3 with real local sessions. Also: a session from an email code keeps the mark `otp` after a new password and a refresh, so an Admin must log in again. Recovery gives the same answer for an unknown email.
- The SQL of Task 1, in a transaction that was undone: a live password session is allowed. An email code, an ended session, a token without a session, and a deactivated Admin are refused.
- **Not tried:** the pages, Turnstile, the speed of the session check, and anything on staging.
