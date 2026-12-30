# Supabase

See the [root development guide](../README.md#local-backend-development) for prerequisites, startup, service URLs, and Angular connectivity checks.

[`config.jsonc`](config.jsonc) defines the local `vowed` stack, including service ports and the database major version. Keep shared backend configuration, migrations, functions, and seed data under version control. Keep local CLI state such as `.temp/` and secret files such as `functions/.env` out of commits.

For CLI commands, run `npx supabase --help` or see the [Supabase local development guide](https://supabase.com/docs/guides/local-development).

## SQL migrations

Use `supabase/migrations/` as the source of truth for application tables, views, functions, grants, and policies. Write each change in a timestamped SQL file named `<timestamp>_<description>.sql`. Let the CLI generate the timestamp and use a short, descriptive name in `snake_case`. The CLI creates the directory with the first migration. Leave service-managed schemas such as `auth`, `storage`, and `realtime` under Supabase's control. [Supabase migration guide](https://supabase.com/docs/guides/local-development/database-migrations)

### Create and apply a migration

With the local stack running, work from the repository root. Use `migration new` to create the file, then write and review its SQL before applying it.

```bash
npx supabase migration new describe_the_change
```

```bash
npx supabase migration up
npx supabase migration list
```

In the project's Supabase CLI version, these commands target the local stack by default. Check the `Target:` line. `migration up` applies pending files in timestamp order. `migration list` compares the repository's migration versions with the database's history. Commit each migration with the application change that needs it. [Supabase CLI target selection](https://supabase.com/docs/guides/local-development/local-and-hosted-projects)

### Inspect drift and correct migrations

After applying pending migrations, compare the live application schema with a scratch database built from the repository's migrations.

```bash
npx supabase db diff --schema public
```

Review any reported difference and capture intentional Studio or SQL edits in a reviewed migration. If a change already exists locally, validate that migration by replaying it from a clean database. For an unpublished draft migration, edit the file and replay it locally. Once a migration is shared or applied in a shared environment, preserve the file and its timestamp. Correct it with a new forward migration. If the file and database histories disagree, investigate the cause before changing the history. [Supabase CLI reference](https://supabase.com/docs/reference/cli/supabase-db-diff)

### Recreate the local database

`db reset` recreates the local database from migrations. It discards local data and untracked schema changes. Use it after confirming the target and saving any local data you need. Obtain approval before executing a destructive reset.

```bash
npx supabase db reset
```

When seeding is enabled, reset loads the configured seed data after running migrations. Use `npx supabase db reset --no-seed` when you need to verify schema replay alone. Check `npx supabase migration list` after a reset. [Supabase local migration guide](https://supabase.com/docs/guides/local-development/database-migrations)

### Development seed data

`supabase/seed.sql` holds three sample packages with placeholder prices and entitlements. It loads after a local reset. To add the packages without a reset, run `npx supabase db query -f supabase/seed.sql`, which is safe to repeat. Never push it to a hosted project. Keep schema changes in migrations and keep the seed file limited to synthetic development records. Use stable fixture values where tests need predictable results. Keep production data, personal information, and credentials out of seed files. [Supabase seeding guide](https://supabase.com/docs/guides/local-development/seeding-your-database)

### Database conventions

- Use `snake_case` for tables and columns. Give each table a primary key, typically `id`, and name foreign-key columns after the referenced entity, such as `event_id`. Choose delete behavior with the data lifecycle in mind.
- Enforce required values, uniqueness, references, and valid ranges in PostgreSQL with `NOT NULL`, `UNIQUE`, foreign keys, and `CHECK` constraints as appropriate. Add indexes for actual lookup, join, or ordering patterns. Check the query plan when performance warrants it.
- Review effective grants and grant roles only the operations they need. Keep RLS enabled on every Data API table and version its policies with the table. Grants control which operations a role can attempt. RLS controls which rows those operations can touch. Verify both as the relevant roles and keep service-role credentials on trusted servers. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)
- For event-owned rows, use an event foreign key and check access to that event using the caller's trusted identity and stored membership or ownership. Apply the check to reads and writes, including an update that would move a row to a different event. Keep references between event-owned rows within the same event. Verify that a caller with access to one event is denied access to another.
- Prefer small, backward-compatible changes. Review locks, constraints, and data loss before applying a migration. For a change that needs a backfill, add the new structure, populate and verify it, then tighten constraints or remove obsolete fields in a later migration. Confirm how affected data can be restored before approving a destructive change.

### Future hosted releases

After the local replay and review, apply the same committed SQL files to staging first, then production through an approved release. When targeting a linked project, verify the project reference and review `npx supabase db push --remote --dry-run`. Run `npx supabase db push --remote` only after approval and verify the result with `npx supabase migration list --remote`. Keep development seed data out of hosted releases. [Supabase migration guide](https://supabase.com/docs/guides/local-development/database-migrations)

## Auth and portal roles

Supabase Auth owns email/password identities. Local configuration enables email sign-in and, **locally only**, [public sign-up](#registration). Hosted projects keep sign-up off. `public.mst_profile` has a `user_id` primary key referencing `auth.users.id`, a required non-blank `full_name`, a role constrained to `ADMIN` or `COUPLE`, and a `created_at` timestamp. One row per user is sufficient for portal access. The profile is removed when its Auth identity is deleted. Profile editing is outside the current workflow, so the table has no update timestamp.

Authenticated users have `SELECT` on `mst_profile`, and the RLS policy limits it to their own row. The anonymous role has no table access. Only trusted operators, server-side provisioning and [`complete_registration`](#registration) can write profiles. The database profile is the sole role source. Keep Supabase secret keys and service-role credentials outside Angular and shared logs. [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security)

### Provision local accounts

1. Start the local stack. If it was running before Auth configuration changed, use `npx supabase stop` followed by `npx supabase start` to load the settings while preserving local data. From the repository root, run `npx supabase migration up` and check `npx supabase migration list`.
2. In local Studio at `http://127.0.0.1:54323`, open **Authentication → Users** and create two users with distinct test emails and strong test passwords. Confirm both accounts and copy their user IDs. Trusted tooling can also use `auth.admin.createUser` with `email_confirm: true` and a server-side key. [Supabase Admin API](https://supabase.com/docs/reference/javascript/auth-admin-createuser)
3. In the local Studio SQL editor, replace the UUID placeholders and assign each user a profile. Use the email and password from step 2 at `/login`, and keep those passwords outside Git.

```sql
insert into public.mst_profile (user_id, full_name, role)
values
    ('<admin-user-uuid>', 'Local Admin', 'ADMIN'),
    ('<couple-user-uuid>', 'Local Couple', 'COUPLE');
```

### Test Auth and profile permissions

With the migrated local stack running, run from the repository root:

```bash
node --test supabase/tests/profiles.integration.test.mjs
```

The test reads the local CLI status in its Node process, verifies that the API URL is loopback, and uses the local secret key to provision and remove disposable test users. Its checks use the public key and actual Auth sessions to verify login, sign-up without access, own-profile reads, row isolation, and mutation denial. Database constraint checks use the trusted client. The temporary accounts and credentials are generated per run.

Hosted projects need their own Auth configuration and the same migrations before enabling portal access. Password recovery and production account provisioning are outside this workflow.

### Sessions and Admin access

An access token stays valid for up to an hour after its session ended, and the API cannot know that. The database therefore asks for the session itself:

| Function              | True when                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| `is_account_active()` | The session in the token still exists and has not passed its own end, and the account is not banned   |
| `is_admin()`          | The above, the session comes from a **login with the password**, and the profile has the role `ADMIN` |

- Every Admin function calls `require_customer_admin()`, which asks `is_admin()`. The Admin policies ask `is_admin()` too, and the Admin Edge Functions call `require_customer_admin()` as the user.
- Logging out, a new password, a ban, a deleted account and a removed Admin role take effect with the next request. A refreshed session keeps its access.
- A session from an email code or a password recovery can use the Couple portal, but no Admin operation. Saving a password does not change that. The Admin must log in with it.
- API users cannot read the `auth` schema. `is_account_active()` runs as the owner and answers only yes or no about the caller.

**What this does not cover:**

- **A session that Auth still accepts can set a new password without the old one,** also a session from an email code. Whoever holds an Admin's session or controls their inbox can therefore log in with a new password and become Admin. A session that was logged out, or a banned account, cannot. Only a second factor that the database enforces closes this. It is required before production.
- **A ban does not delete the session** when it is set in the dashboard or with the Admin API. After the ban is lifted, the old session works again. `set_customer_active` deletes the sessions. If an Admin account was misused, change its password too.
- **Signed photo links keep working after the session ends,** because Storage does not ask for a session again. The app asks for view links of 1 hour, and guests get the same. **This is not a limit for couples:** with their own token, someone can ask Storage directly for a link that lasts for years. It works until the file is deleted or the signing key changes. Upload links last 2 hours. Files that were already downloaded cannot be taken back.
- A request that is already running finishes.
- When Auth refuses a refresh token that is used twice, it does not end the session by itself. Log out everywhere or change the password.
- An ended couple session reads empty lists instead of an error, until the app next refreshes the session.
- Guests have no account. Their access follows the event and does not depend on sessions.

```bash
node --test supabase/tests/sessions.integration.test.mjs
```

The test uses real Auth sessions and sends the old tokens directly to the API. It also fails when a function that signed-in users can call is in neither of its lists. Decide who may call a new function, and add it there.

## Customer management

A customer is a `COUPLE` profile linked to a Supabase Auth identity. The profile owns the name and application role. Auth owns the email. Customer responses join those values at read time. A database role check reads the caller's own profile, and the customer RPCs expose only the customer fields listed below. Existing own-profile access stays on the `mst_profile` table.

### API contract

Each operation requires an Admin's signed-in Supabase access token. Set `apikey` to the project's publishable key, `Authorization` to `Bearer <admin-access-token>`, and `Content-Type` to `application/json`. Use `POST` with these paths and bodies in Insomnia. For the local stack, the base URL is `http://127.0.0.1:54321`.

| Operation                | Path                               | Example JSON body                                                         | Success                                          |
| ------------------------ | ---------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------ |
| Create                   | `/functions/v1/create-customer`    | `{"email":"couple@example.test","full_name":"Sample Couple"}`             | `201`, customer object plus `invitation_status`  |
| List                     | `/rest/v1/rpc/list_customers`      | `{"page_limit":25,"page_offset":0}`                                       | `200`, array of customer objects, newest first   |
| Detail                   | `/rest/v1/rpc/get_customer`        | `{"customer_id":"<customer-uuid>"}`                                       | `200`, one-element array                         |
| Update name              | `/rest/v1/rpc/update_customer`     | `{"customer_id":"<customer-uuid>","new_full_name":"Updated Couple Name"}` | `200`, one-element array with the updated record |
| Resend invitation        | `/functions/v1/resend-invitation`  | `{"customer_id":"<customer-uuid>"}`                                       | `200`, `{"invitation_status":"SENT"}`            |
| Deactivate or reactivate | `/rest/v1/rpc/set_customer_active` | `{"customer_id":"<customer-uuid>","active":false}`                        | `200`, one-element array with the updated record |
| Delete                   | `/rest/v1/rpc/delete_customer`     | `{"customer_id":"<customer-uuid>"}`                                       | `204`                                            |

A customer object has `user_id`, `email`, `full_name`, `created_at`, `is_active`, `invitation_status`, `invitation_sent_at`, `activated_at`, `can_resend_invitation`, `resend_available_at`, `can_delete` and `self_registered`. It comes from the view `vw_customer`, which has no API access of its own. Creation returns only the first four and `invitation_status`. Names are trimmed and must contain 1–120 characters. Creation accepts an email address of at most 254 characters, trims it, and normalizes case. An existing Auth identity produces `409`, even if it has no customer profile. That can be someone who has not finished registering, so the message says to ask them to log in with a code, which also continues a registration. List requests accept 1–100 rows with a nonnegative offset and default to 25 rows from the start. Updates accept only the name. Email changes require a separate Auth workflow.

The Edge Function returns `code` and `message` on errors. PostgREST RPC errors also include its standard `details` and `hint` fields.

| Status | Meaning                                                                                             |
| ------ | --------------------------------------------------------------------------------------------------- |
| `400`  | Invalid input, UUID, name, or pagination                                                            |
| `401`  | Missing or invalid user session                                                                     |
| `403`  | Signed-in caller lacks Admin access                                                                 |
| `404`  | Customer unavailable or RPC arguments do not match the operation                                    |
| `405`  | Unsupported method on the function                                                                  |
| `409`  | `EMAIL_EXISTS`, `INVITATION_NOT_ALLOWED` or `CUSTOMER_HAS_RECORDS`                                  |
| `429`  | `INVITATION_TOO_SOON`: an invitation was requested less than 5 minutes ago                          |
| `502`  | Auth unavailable, Auth creation failed, or profile creation failed and the new identity was removed |
| `500`  | Unexpected failure or provisioning state requiring review                                           |

### Provisioning and activation

The Edge Function verifies the caller's session with Auth and checks their database role before using its server-side credentials. Auth creates an unconfirmed identity, and the function writes a `COUPLE` profile. Only then does Auth send the invitation. The outcome is saved on the profile and returned as `invitation_status`.

Auth creation and profile writes are separate operations. The function uses a server-generated ID to identify this request's identity. If a profile write fails, it checks whether the expected profile was saved before attempting compensation. It removes only the new identity when it can confirm that the profile is absent. An uncertain or failed cleanup returns `PROVISIONING_REVIEW_REQUIRED` with a request ID for operator reconciliation. Treat that result as a review item before retrying. [Supabase Auth invitations](https://supabase.com/docs/guides/auth/users)

Local invitations are delivered to Mailpit at `http://127.0.0.1:54324`. [Supabase Admin invite API](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail)

### Invitation status

| Status      | Meaning                                                                     |
| ----------- | --------------------------------------------------------------------------- |
| `PENDING`   | Sending was started, and Auth's answer was lost or not saved                |
| `SENT`      | Auth accepted the email for sending. Delivery is not tracked                |
| `FAILED`    | Auth reported that the email could not be sent                              |
| `ACTIVATED` | The customer saved a password, or [registered](#registration) themselves    |
| `UNKNOWN`   | The account is older than this record, or was created without an invitation |

- **Activation** is recorded by a trigger on `auth.users` when the password changes after the email was confirmed. Opening or using the link is not enough. Setting a password for a confirmed customer with the Admin API also counts.
- **Existing accounts:** the migration marks an account as `SENT` only when Auth recorded an invitation that was never used. The others stay `UNKNOWN`.
- **Resending** is refused for activated and deactivated customers, within 5 minutes of the last request, and for `UNKNOWN` customers with a confirmed email, because they may already have a password. Auth's own hourly email limit also applies. The new link replaces the old one.
- **An `UNKNOWN` customer who cannot log in** has no resend button. If they have no events or requests, delete the customer and create them again. Customers with records wait for password recovery. Do not set a password for them by hand.
- **Unfinished activation:** Auth does not invite a confirmed user. For a customer who used the link but saved no password, `start_invitation_resend` makes the email unconfirmed again and ends that session.

### Registration

**Public sign-up is on in the local stack only, for development. It stays off on staging and in production,** and the registration page shows that it is closed. Never run `supabase config push`, because it would switch sign-up on in the hosted project. The remaining work is in the [plan](../docs/superpowers/plans/2026-12-27-customer-accounts.md).

`POST /rest/v1/rpc/complete_registration` with `{"new_full_name":"Aisyah Rahman"}` gives the signed-in account a customer profile. It returns `204`. It checks in this order:

| Check                                                    | Answer                      |
| -------------------------------------------------------- | --------------------------- |
| The session has ended, or the account is banned          | `403`, code `42501`         |
| The email is not verified                                | `409`, `EMAIL_NOT_VERIFIED` |
| The account already has a profile                        | `204`, nothing changes      |
| The name is not 1 to 120 characters long, after trimming | `400`, code `22023`         |

- The account comes from the session, and the role is always `COUPLE`. Nothing that the browser sends or stores in Auth can change that.
- It can be repeated after a lost answer. Simultaneous calls give one profile. An Admin or an invited customer keeps their profile.
- The profile has `self_registered = true` and counts as activated. Admins see "Registered on the website".
- **Without a profile, an account reads nothing and cannot send a booking,** so an unfinished registration is harmless.
- `submit_booking_request` also needs a verified email, because sending an invitation again makes it unverified.
- **The database cannot see whether the person chose a password,** because Auth saves a random one for accounts without it. Someone who calls the API directly can skip that step. They only affect their own account, and can still log in with a code.
- **Someone can sign up with another person's email first and choose a password.** Auth removes that password when it accepts the owner's request for a code. So the page must ask for a code before it accepts one, and must not accept a code when Auth refused the request. Keep hosted sign-up off until that page exists and the tests below also pass on staging.

#### Codes by email

Customers can log in with their password or a code. Admins need their password, because a code [gives no Admin access](#sessions-and-admin-access).

| Setting in `config.jsonc`                          | Value  | Reason                                                                                                     |
| -------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------- |
| `enable_confirmations`                             | on     | A sign-up gets no session before the email is verified                                                     |
| `otp_length`, `otp_expiry`                         | 8, 1 h | Invitations use the same time                                                                              |
| `max_frequency`                                    | 60 s   | One email a minute for each address                                                                        |
| `secure_password_change`                           | on     | A session older than 24 hours cannot set a new password without a code. A newer stolen session still can   |
| Templates `confirmation`, `magic_link`, `recovery` | one    | [`code.html`](templates/code.html). Auth picks one by the state of the account, so all three look the same |

- The email has a code and no link, so an email scanner cannot use it up, and the person stays on the page that asked. The subject and preview do not show the code.
- A wrong, used, replaced or expired code gives the same answer, `otp_expired`.
- **What Auth still reveals.** The first request gives the same answer for every address. A **second recovery request within a minute** gives `over_email_send_rate_limit` only when the account exists, and `signUp` with a password gives `user_already_exists`. The page must show one message for all of these. Someone who calls Auth directly can still tell the difference. The security check for robots makes that harder, but does not remove it.
- **While registration is open, a login code for an invited customer replaces the invitation link,** which then answers `otp_expired`. Anyone who knows the address can cause this. Asking for a recovery code leaves the link working until that code is used. While registration is closed, Auth sends an invited customer no login code at all (`signup_disabled`). So the app always logs in with a recovery code, and never cancels a link itself. Either code activates the account, and an Admin can send a new invitation.
- **In the app,** [`AccountCodeService`](../src/app/core/auth/account-code.service.ts) handles login, registration and recovery. The session of a code stays in memory until the password and name are saved, so a login in another tab cannot redirect them. An interrupted step can be repeated. The service hides the revealing answers above, but only for people who use the page.
- **Vowed has no email change, and its email for one has no link or code** ([`email-change.html`](templates/email-change.html)). Anyone with an account can ask Auth directly to move it to another address. With Auth's standard email, a person who clicks the link hands their address to that account, and its password then works. Set this template in every hosted project **before** sign-up is switched on.
- A repeated login still uses Auth's standard email, because the app has none.
- **Logins never come from the address of a page.** The library would accept tokens in a link by default, so anyone could log a visitor in to the sender's account. `detectSessionInUrl` is off for every client.
- No code or password was found in the logs of the local Auth, gateway, database, API and functions after these tests.

```bash
node --test supabase/tests/registration.integration.test.mjs
```

#### Security check and rate limits

Auth refuses these requests with `400`, `captcha_failed`, unless they carry a token from [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) in `gotrue_meta_security.captcha_token`: login with a password (`/token`), `/signup`, `/otp`, `/recover` and `/resend`. No account or email results from a refused request.

- **Not covered by the check:** checking a code (`/verify`), activating an invitation, renewing a session, saving a password, the Admin API with the secret key, and everything that guests do. Guest pages do not load Cloudflare's script.
- **A token works once, for five minutes.** The app gets a new one directly before each request, also for every retry and resend.
- **The local stack uses Cloudflare's public test keys.** The local test secret accepts **any** text as a token, so it must never be used in a hosted project. Staging must be tested with a made-up token, which has to be refused.
- The site key is public and is set as `turnstileSiteKey` in the environment file. **The secret key belongs only in the Supabase dashboard.** With an empty site key, the app shows no check, and logging in fails if Auth requires one. So publish the website first, and switch the check on in Auth afterwards.
- An API client such as Insomnia needs a token too. Locally, send `XXXX.DUMMY.TOKEN.XXXX`.

Auth counts requests for each internet address, and then answers `429`. These are Supabase's defaults, which the app does not change:

| Requests                                                           | Limit                                         |
| ------------------------------------------------------------------ | --------------------------------------------- |
| Codes, sign-ups and recovery together, also without a passed check | 30 in 5 minutes for each address              |
| Checking a code                                                    | 30 in 5 minutes for each address              |
| Login with a password and renewing a session                       | 150 in 5 minutes for each address, 30 at once |
| Emails to one person                                               | One a minute                                  |
| All emails of the project                                          | Set in the dashboard with the email provider  |

- Checking a code has no security check, so the limit protects it: 360 guesses an hour from one address, against 100 million codes that work for an hour. Someone with many addresses gets more guesses, but the chance stays small.
- People behind one shared connection, such as at a wedding venue, share a limit. Guests are not affected, because they do not use Auth.
- The local stack does not know the address of a request, so these limits do not work there. They were confirmed on 30 December 2026 with a temporary copy of local Auth that did: the 31st request was refused, and another address still worked. Password logins were refused after 30 at once. Hosted limits are still to be read from the dashboard.

```bash
node --test supabase/tests/security-check.integration.test.mjs
```

### Deactivation and deletion

- **Deactivation** sets `auth.users.banned_until`, which is the only record of it. Auth then refuses sign-in and refresh, and the customer's sessions are deleted. Access tokens last up to an hour, so the database also [checks the session](#sessions-and-admin-access) for profiles, events, requests, guests, wishes and photos. `publish_event` and `withdraw_booking_request` check the account themselves. Events stay online for guests.
- **Deletion** is allowed only without events and booking requests. It removes the Auth user and profile and writes the history in one transaction, so it cannot stop halfway. The history keeps the customer ID, name, creation date and last invitation status, but not the email.

### Dependencies on Supabase Auth internals

Creating users and sending invitations use the supported Admin API. These parts work on the `auth` schema directly:

| Dependency                                                                                                            | Why not the Admin API                                                                              |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Trigger on `auth.users.encrypted_password`, which also reads `email_confirmed_at`                                     | Auth has no event for a saved password. Without it, activation would depend on the browser         |
| `start_invitation_resend` clears `email_confirmed_at`                                                                 | The API can confirm an email but not undo it, and it does not invite confirmed users               |
| `set_customer_active` writes `banned_until` and deletes `auth.sessions`                                               | The API writes the same column, but cannot end another user's sessions or save the history with it |
| `delete_customer` deletes from `auth.users`                                                                           | The API deletes the same row, but a booking could arrive between the check and the deletion        |
| `vw_customer`, `is_account_active` and `require_verified_email` read `email`, `email_confirmed_at` and `banned_until` | Row policies and lists cannot call an API                                                          |
| `is_account_active` reads `auth.sessions` and the token's `session_id`, and `is_admin` the token's `amr`              | A token does not show that its session ended                                                       |

- If an Auth upgrade changes behaviour, activation, deactivation or deletion could stop working. The customer tests cover each row above and check that bans from the app and the Admin API mean the same, so run them before and after such an upgrade.
- Business records do not depend on these functions. Foreign keys refuse to delete a login that has events, booking requests or confirmed purchases, also from the dashboard.
- Photo links that the couple opened before being deactivated keep working for an hour, or longer when they were [made outside the app](#sessions-and-admin-access), like any [view link](DATABASE_DESIGN.md#7-security-and-data-integrity).

### Account activation

The invite template in [`templates/invite.html`](templates/invite.html) links to the app's `/activate-account?token_hash=…&type=invite` page, built from the Auth Site URL. Opening the link does not use up the invitation. The page exchanges the token with `verifyOtp` only when the customer submits a new password, so email scanners that open links cannot consume it. It then sets the password with `updateUser` and opens the Couple portal. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

The design comes from the [brand kit](../design/email/vowed-brand/README.md). The [code email](#codes-by-email) uses the same design. The other emails of the [email kit](../design/email/vowed-emails/README.md) are references only. The invitation logo is `public/images/vowed-logo-email.png`, loaded from the Site URL, so the website must be deployed before the template is used. After changing the template locally, restart the stack.

- Auth rejects an unknown, expired or already-used token with `otp_expired`. Each invitation works once, until `auth.email.otp_expiry` passes.
- **A new password needs at least 10 characters, with a letter from A to Z and a number.** The rules are `auth.minimum_password_length` and `auth.password_requirements` in `config.jsonc`, and must be set in the dashboard of a hosted project. The activation page mirrors them, and Auth enforces them. Auth also rejects passwords longer than 72 bytes.
- **Existing passwords keep working,** also shorter ones, because Auth checks the rules only when a password is set. Those customers get a stronger one when they next change it, which needs password recovery.
- Only a `COUPLE` profile is activated. Any other account's session is discarded before a password is set. Opening an invitation never ends an existing login. The customer can go to their portal, or choose to use the invitation. If another account is logged in then, it stays logged in, and the new customer logs in with their password afterwards.
- The invitation session stays in memory on the activation page, so a login in another tab cannot redirect the password change to another account. The browser is signed in only after the password is saved, and only if no other account is logged in.
- Before activation, an invited identity has a random password that nobody knows, so it cannot sign in. Whoever holds the invitation link can open a session for that account, which is the same trust Auth's invite links already rely on.

Template and Site URL changes take effect after `npx supabase stop` and `npx supabase start`, which keep local data. Invitations sent before the change still use Auth's default link, which no longer logs anyone in. Send those customers a new invitation.

A hosted project needs the same template and a Site URL set to its app origin before invitations work. Hosted projects on the built-in email service may not allow template changes, so production email needs custom SMTP or a plan that permits custom templates.

### Run and test locally

Apply the migrations and start the function from the repository root:

```bash
npx supabase migration up
npx supabase functions serve
```

Keep the function server running while using Insomnia or running the integration suite. The CLI injects the function's server-side keys. In a separate terminal, run:

```bash
node --test supabase/tests/customers.integration.test.mjs
```

The integration suite uses disposable local identities and tests both the standard API and failure recovery. Keep real tokens and server keys out of Insomnia exports and Git.

## Packages

`cfg_package` holds what Dua Dara sells: price and promotion, features, themes, photo filters, printed invitations, upload and retention days, and the storage limit of an event. Media quality, file sizes and the 30-second video limit are application settings, so they have no columns. There are no photo, video or guest limits. The reasons are in [DATABASE_DESIGN.md](DATABASE_DESIGN.md).

| Caller   | Operation                            | Rules                                                                                                                 |
| -------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Anyone   | `rpc('list_public_packages')`        | Active packages in display order. Promotion fields are `null` unless it is running. `storage_gb` is the storage limit |
| Admin    | Select, insert, update `cfg_package` | New packages start as `hidden`. Invalid values return `23514`, and a repeated name returns `23505`                    |
| Couple   | None on the table                    | Reads return no rows, updates change none, and inserts return `42501`                                                 |
| Everyone | Delete                               | Not allowed. Set `status` to `inactive` instead                                                                       |

- The Admin package pages use the table through [`package.service.ts`](../src/app/features/packages/package.service.ts). They do not read or change promotions, badges and display order, which have no screen yet.
- **Every package includes `qr` and `download`.** A package without them returns `23514`.
- **No package can include `video` until videos are built.** The constraint `cfg_package_video_paused` returns `23514`. Drop it in the release that makes videos work. Bookings and events agreed earlier keep the feature. It also needs `camera` or `gallery_upload`.
- **The homepage shows the active packages and add-ons** in the order of these functions, with the running promotion price. It leaves out `video` and `download`, because neither works yet. Names and descriptions appear in the language they were typed in.
- `aud_activity_log` records each new or changed package with the Admin and the values before and after. The API cannot read or change it.
- **`printed_invitations`** is how many printed cards the package includes, 0 for none. An event keeps the agreed number. Bookings from before 27 December 2026 have no number in their `package_snapshot`, which means 0. Vowed does not track design, printing or delivery.
- Package changes never affect sold events, because each event has its own copy of the values.

With the migrated local stack running:

```bash
node --test supabase/tests/packages.integration.test.mjs
```

## Add-ons

`cfg_addon` holds optional products and services, such as printed QR codes: name, description, unit price, the most that one booking can have, and a status. Vowed tracks no stock or schedule. An Admin checks availability before approving a booking.

| Caller   | Operation                                             | Rules                                                                                               |
| -------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Anyone   | `rpc('list_public_addons')`                           | Active add-ons in display order, with the ID, name and description of their service                 |
| Admin    | Select, insert, update `cfg_addon`, `cfg_addon_group` | New add-ons start as `inactive`. Invalid values return `23514`, and a repeated name returns `23505` |
| Couple   | None on the tables                                    | Reads return no rows, updates change none, and inserts return `42501`                               |
| Everyone | Delete                                                | Not allowed. Set `status` to `inactive` instead                                                     |

- **A service with options** is a row in `cfg_addon_group`, and its options are add-ons with that `group_id`. A booking has at most one option of each service, otherwise `ADDON_OPTION_CONFLICT` (409) is returned. An add-on that was booked before it joined a service stays a single add-on in that booking, so an Admin can still add an option of the service next to it. An option always has a maximum quantity of 1.
- **An add-on without a service** is sold on its own, up to its maximum quantity, such as extra printed cards per piece.
- A service has no status. Customers see it while one of its options is active.
- Names are unique within a service, and among the add-ons without one.
- The agreed name of an option includes its service, such as `Ice cream booth: 200 servings`.
- **A booking also keeps the service that an option had.** Moving, renaming or grouping add-ons later never changes a booking or makes it invalid.
- **Create services only after a website that supports them is live.** An older website shows options without the name of their service.

A booking keeps its own copy of the name and price in `trn_booking_addon`, so changes never reach it. `aud_activity_log` records every change to an add-on or service.

## Business settings

`cfg_business_setting` has one row. `whatsapp_number` is the number that customers contact, as digits with the country code, such as `60123456789`. Admins change it at `/admin/settings`, and every change is recorded. Everyone can read it with `rpc('get_whatsapp_number')`, which returns `null` until it is set. Never put the number in code or in a migration.

`publishing_enabled` decides whether couples can publish invitations, for all events at once. Admins change it on the same page. Signed-in users read it with `rpc('is_publishing_enabled')`, only to explain the pause. `publish_event` enforces it.

- **It starts off in every new database,** so production stays closed until an Admin turns it on. The local seed file turns it on. On staging, an Admin does.
- **While it is off,** `publish_event` returns `409` with `PUBLISHING_PAUSED`. Couples can still edit and preview their events.
- **Published invitations are not affected.** Their links, guests, uploads and later edits keep working.

The homepage, its footer and the customer's bookings link to a WhatsApp chat with this number, with a message filled in. Without a number, or when it cannot be read, they show no link and everything else keeps working. Vowed never sends a message itself: the person presses send in WhatsApp.

Run this suite on its own, because it pauses publishing for a few seconds and other suites publish events:

```bash
node --test supabase/tests/settings.integration.test.mjs
```

Run this suite by itself. It pauses publishing for the whole database for a moment, so the event suites can fail with `PUBLISHING_PAUSED` at the same time.

## Bookings and events

| Table                  | Holds                                                               | Couple                               | Admin                            |
| ---------------------- | ------------------------------------------------------------------- | ------------------------------------ | -------------------------------- |
| `trn_booking_request`  | A booking before payment, with the agreed price, package and phone  | Reads own without `package_snapshot` | Through the functions below      |
| `trn_booking_addon`    | The add-ons of a booking, with the agreed name, price and quantity  | Through `list_own_bookings`          | Through the functions below      |
| `mst_event`            | Event details, invitation and the entitlements in effect            | Reads own, edits invitation fields   | Reads all                        |
| `trn_event_purchase`   | Each confirmed payment, with a copy of what the event then included | No rows                              | Reads all                        |
| `trn_payment`          | History only: attempts to pay with the former test bank             | Reads own                            | Reads all                        |
| `cfg_payment_provider` | History only: the former test bank                                  | No access                            | No access                        |
| `cfg_event_storage`    | Storage ceiling and internal note                                   | No rows                              | Reads all, edits `internal_note` |

Visitors and the server key have no access to these tables. Nobody can delete from them through the API.

| Caller | Function                   | Result                                                                                                                                                                                                                                                                                           |
| ------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Admin  | `create_booking_request`   | Records a booking for a customer, approved at once. Takes the wedding details, phone, package, add-ons and total. Needs a package that is not inactive, and a date from today onwards. Returns its ID                                                                                            |
| Admin  | `list_booking_requests`    | Newest first, by status, customer and reference. Includes the reference, customer, phone, agreed package, add-ons, total and the reason for closing                                                                                                                                              |
| Admin  | `approve_booking_request`  | Lets the customer pay and keeps the approved total. Takes `reviewed_version`, and `customer_informed` after [changes](#changes-to-a-booking)                                                                                                                                                     |
| Admin  | `correct_booking_addons`   | Replaces the add-ons before payment                                                                                                                                                                                                                                                              |
| Admin  | `get_booking_request`      | One request, with the same columns                                                                                                                                                                                                                                                               |
| Admin  | `correct_booking_request`  | Changes the event name, date, venue, attendance and phone before payment                                                                                                                                                                                                                         |
| Admin  | `confirm_booking_payment`  | Records the full payment of an approved booking and creates its event in one step. Takes `reviewed_version`, the payment, and `customer_informed` after [changes](#changes-to-a-booking). Returns the event ID. Everything else comes from the booking. This is the only way to create an event. |
| Admin  | `correct_payment`          | Corrects the reference or date of a recorded payment. Needs a reason. The amount cannot change                                                                                                                                                                                                   |
| Admin  | `list_events`              | Paid events by stage, closest wedding first, with customer, deadlines and storage                                                                                                                                                                                                                |
| Admin  | `get_event`                | One event, with the same columns                                                                                                                                                                                                                                                                 |
| Admin  | `list_event_history`       | The 100 newest entries about an event and the booking it came from                                                                                                                                                                                                                               |
| Admin  | `list_booking_history`     | The 100 newest entries about a booking, up to its payment. The same columns                                                                                                                                                                                                                      |
| Admin  | `correct_event_details`    | Changes the event name, venue and attendance of a draft or published event. The date has its own function                                                                                                                                                                                        |
| Admin  | `upgrade_event`            | Adds a paid purchase and raises the event's entitlements, before or after publishing                                                                                                                                                                                                             |
| Admin  | `extend_event`             | Gives more upload days, retention days or storage without a payment. Needs a reason. Values left out stay the same                                                                                                                                                                               |
| Admin  | `update_event_date`        | Moves the event. Needs a reason and a date from today onwards. See [deadlines](#deadlines-when-an-event-moves)                                                                                                                                                                                   |
| Admin  | `cancel_event`             | Cancels a draft or published event for good. Needs a reason                                                                                                                                                                                                                                      |
| Admin  | `correct_request_package`  | Changes the package before payment. The new package’s current price and contents replace the agreed ones                                                                                                                                                                                         |
| Admin  | `decline_booking_request`  | Refuses an unpaid booking. Needs a reason                                                                                                                                                                                                                                                        |
| Admin  | `cancel_booking_request`   | Stops an unpaid booking that the customer no longer wants. Needs a reason. A paid one is an event: use `cancel_event`                                                                                                                                                                            |
| Couple | `withdraw_booking_request` | Closes their own unpaid request                                                                                                                                                                                                                                                                  |
| Couple | `submit_booking_request`   | Sends a booking for approval. Takes the wedding details, phone, package, add-ons and total. Needs a verified email, a package on sale and a date from today onwards. Returns its ID                                                                                                              |
| Couple | `list_own_bookings`        | Their 50 newest bookings, with reference, package name, price, add-ons, total, printed invitations, storage limit, `approved_total_sen` and `customer_update_needed`                                                                                                                             |
| Couple | `publish_event`            | Returns the link name. Needs names, start time, venue, theme and welcome message. Publishing again returns the same name. An Admin can pause it in the [settings](#business-settings)                                                                                                            |

Calling an Admin function without the Admin role returns `42501`. Other errors have a stable code in `details`: `EVENT_NOT_FOUND`, `CUSTOMER_NOT_FOUND`, `CUSTOMER_DEACTIVATED`, `REQUEST_NOT_FOUND`, `PAYMENT_ALREADY_RECORDED`, `BOOKING_REFERENCE_GIVEN`, `EVENT_COMPLETED`, `EVENT_CANCELLED`, `PACKAGE_UNAVAILABLE`, `REQUEST_NOT_OPEN`, `REQUEST_NOT_APPROVED`, `REQUEST_CHANGED`, `CUSTOMER_NOT_INFORMED`, `PRICE_CHANGED`, `ADDON_UNAVAILABLE`, `ADDON_QUANTITY_EXCEEDED`, `ADDON_OPTION_CONFLICT`, `AMOUNT_MISMATCH`, `PAYMENT_NOT_FOUND`, `NOTHING_TO_UPGRADE`, `NOTHING_TO_CHANGE`, `CANNOT_REDUCE`, `EVENT_NOT_READY`, `UPLOAD_PERIOD_ENDED` and `PUBLISHING_PAUSED`. A second open request for the same customer, event name and date returns `23505`. Invalid values return `23514` or `22023`.

- **The booking reference,** such as `VWD-2026-000123`, has the year of booking in Malaysia and one running number that never restarts. The database creates it, and nobody can change it, or the `id`, `booking_number` and `created_at` of a booking. Numbers can have gaps, because a refused booking uses one up. No API role can use the number sequence. Never reset it. **It is for people, not for access:** no function finds a booking by its reference for a customer or visitor. `reference_search` of `list_booking_requests` finds a whole reference or any part of it, ignoring case, spaces and hyphens.
- **Never drop and add `booking_number` or `reference` again.** Existing bookings would get other references than customers were told. Correct problems with a new migration.
- **A booking reference is not a payment reference.** Payments refuse one with `BOOKING_REFERENCE_GIVEN` (409). A bank reference that only contains one is accepted.
- **The agreed package** is a copy that a trigger takes when a package is chosen, with the price of a promotion that is running. Clients cannot send it. It holds internal storage, so `package_snapshot` is not granted, and `select *` on the table fails.
- **Status of a request:** `submitted` waits for an Admin, `approved` waits for payment. Then it is `booked`, `declined`, `cancelled` or `withdrawn`. `list_booking_requests` also takes `open` (the first two).
- **Customers send a booking** with `submit_booking_request`. The customer always comes from the session. Direct inserts into `trn_booking_request` return `42501`. An older booking may have no package. An Admin then chooses one with `correct_request_package` before approving.
- **Stage of an event:** `list_events` and `get_event` return `draft`, `published`, `ended` or `cancelled`. An event is `ended` from the day after `retention_ends_on`, because nothing marks events as completed yet. `list_events` also takes `current` (the first two).
- **Unpaid bookings do not expire.** No period is approved.
- **Deactivated customers** get no new requests, bookings, upgrades or confirmed payments. Reactivate the account first.
- **A payment is recorded once.** A reference that any purchase already uses is refused, ignoring case and outer spaces, for bookings and upgrades. This also applies to the payment of a cancelled event, whatever the new total is. A new booking needs its own payment. For one transfer that pays for two events, give each part its own reference, such as `REF (1/2)`.
- **The amount must equal the total exactly.** There are no deposits, part payments or discounts at this step. Anything else returns `AMOUNT_MISMATCH`, also when the total changed after the Admin opened the page.
- **An Admin approves or confirms what they read.** Bookings come with a `version`, which changes with every correction but not with the status. Send it back as `reviewed_version`. When the booking was corrected meanwhile, `REQUEST_CHANGED` is returned.
- **Add-ons in a booking** are sent as `[{ "addon_id": "…", "quantity": 2 }]`, or `[]` for none. The database sets the names and prices. An add-on that was agreed keeps its price when only its quantity changes, also after it was deactivated. Its quantity can always go down, and up to the current maximum. A new one gets today’s price.
- **The caller sends the total that they saw** as `reviewed_total_sen`. When a price changed meanwhile, the booking is refused with `PRICE_CHANGED`, so nobody agrees to a price unseen.
- **`contact_phone`** is digits with the country code. It is empty only for bookings from before 25 December 2026.
- **Upgrades only add.** Each value keeps the better of the event and the new package, so an upgrade from 20 to 50 printed invitations gives 50 in total, and features, themes and filters are combined. There are no downgrades or refunds.
- **What was bought never changes.** Only a mistyped payment reference or date can be corrected, with `correct_payment`. After a purchase, fix a wrong package with `upgrade_event`, or with `cancel_event` and a new booking. The old request stays linked to the cancelled event, so record a new booking.
- **Revenue:** read `revenue_purchase`, never `trn_event_purchase`. It includes the payments of cancelled events, because refunds are handled outside Vowed. It leaves out simulated purchases, and events that were booked again with the same payment before 27 December 2026 count once.
- **Cancelling** closes the event to guests and stops all edits, upgrades and publishing. The couple and Admin can still read it, and its purchases and history stay. It does not refund the payment automatically, changes no payment, deletes nothing, and cannot be undone. Only an Admin can do it, with a reason. Customers ask for it on WhatsApp.
- **A wedding that only moves is not cancelled.** Use `update_event_date`, which keeps the event, its link and its payment.
- **Dates** follow Malaysian time. Uploads and retention count from the event date.
- `aud_activity_log` records every booking that is sent or recorded, its corrections, approval, decline and cancellation, confirmed and corrected payments, and changes to the event. The table stays closed to the API. Admins read the entries with `list_event_history` and `list_booking_history`, which return the name of the person, the reason, `changes` for a fixed list of fields, and `customer_informed` when the Admin confirmed that the customer knows about a changed booking.

### Changes to a booking

`correct_request_package` and `correct_booking_addons` change what a customer agreed to, so the customer must know before the booking goes on.

- **Every change sets `customer_update_needed`,** also when the total stays the same or returns to the old amount. The next `approve_booking_request` or `confirm_booking_payment` then needs `customer_informed: true`. Without it, `CUSTOMER_NOT_INFORMED` (409) is returned. The confirmation is recorded with the Admin, and it clears the mark. Vowed sends no message itself.
- **A changed total also ends the approval.** The booking returns to `submitted`, and payment is refused with `REQUEST_NOT_APPROVED` until an Admin approves it again. A change that keeps the total keeps the approval.
- **`approved_total_sen`** is the total that was approved last, or `null`. The current total is always calculated from the agreed package and add-ons.
- **History:** each correction records the packages or add-ons with both totals, and whether it ended an approval. A new approval is `request_reapproved`, with the total before and after.
- Correcting the wedding details changes neither.
- An older website sends no `customer_informed`. It cannot approve or confirm a booking after such a change.

### Couples set up and publish an event

The Couple pages use [`couple-event.service.ts`](../src/app/features/couple/couple-event.service.ts). There is no function for editing: couples update their own row in `mst_event`.

- **They may change** `start_time`, `venue_name`, `venue_address`, `city`, `bride_name`, `groom_name`, `heading`, `welcome_message`, `theme`, `decoration`, `language`, `uploads_enabled` and `wishes_enabled`. Every other column returns `42501`, so the date, deadlines and package stay with the Admin.
- **`heading` is the event title** on the invitation. `event_name` is the name on the booking, which only an Admin corrects.
- **A theme outside the package,** or removing a detail that publishing needs, returns `23514`.
- **An update of a cancelled, completed or foreign event changes no row** and returns no error. Select the row in the same call to notice it.
- **Publishing cannot be undone.** Later edits keep the same link. No separate purchase check is needed, because `confirm_booking_payment` creates an event and its purchase together, and nobody can delete them.
- **The QR code** holds only the invitation link and is made in the browser, so no other service sees the link. The app shows it when the package has `qr`. This is a display rule, because anyone can make a QR code of a link they have.

### Payments

Customers pay Dua Dara directly, outside Vowed. The approved workflow:

1. The customer sends a booking, or an Admin records one. Admins see it at once, whether or not the customer also writes on WhatsApp. The app offers WhatsApp only for a booking that it has read back from the database.
2. An Admin checks that the date and add-ons are available, corrects the booking if needed, and approves it.
3. The Admin sends the payment instructions on WhatsApp. The customer's number on the booking opens the chat, in whichever WhatsApp account that device uses, so use a device with the business account.
4. When the full amount has arrived, the Admin enters the amount, reference and date. `confirm_booking_payment` records the payment with the Admin's identity, and creates the draft event.

**A WhatsApp message proves nothing.** The sender can change its text. Check details and totals on the booking, and money in the bank account.

Nobody else can confirm a payment, and no event exists without one. Two Admins who confirm at the same moment create one event.

**The simulated FPX bank is removed.** Its payment attempts stay in `trn_payment`. Purchases made with it keep `is_simulated = true` and never count as revenue, also after an upgrade or rebooking of such an event. For real online payments later, design the provider integration again. It must create the event through the same function that an Admin uses.

### Deadlines when an event moves

| Event     | Moved later        | Moved earlier                                                                                    |
| --------- | ------------------ | ------------------------------------------------------------------------------------------------ |
| Draft     | Deadlines move too | Deadlines move too                                                                               |
| Published | Deadlines move too | Deadlines stay. They become earlier only with `allow_shorter_deadlines: true`, which is recorded |

`kept_uploads_end_on` and `kept_retention_ends_on` hold the minimum for a published event that has moved. Upgrades and extensions still count days from the event date, so they change a kept deadline only when the result is later.

### Deactivate an account

An account that bought an event or confirmed a payment cannot be deleted. Deactivate it with trusted server tooling instead. Auth then rejects sign-in and the records stay. There is no screen for this.

```js
await trusted.auth.admin.updateUserById(userId, { ban_duration: '876000h' }); // 'none' reactivates
```

This applies at once, also to sessions that are already open.

### Run the bookings and events tests

With the migrated local stack running:

```bash
node --test supabase/tests/bookings.integration.test.mjs supabase/tests/events.integration.test.mjs supabase/tests/event-management.integration.test.mjs
```

## Guests and wishes

The guest pages at `/e/:eventSlug` use these functions through [`supabase-guest-api.service.ts`](../src/app/features/guest/supabase-guest-api.service.ts). QR codes will contain the event link, so they need nothing here.

A guest has no account. The browser creates a random secret for one event, keeps it in `localStorage`, and sends it with every call. Only its SHA-256 hash is stored. Names are not verified and need not be unique: each secret is its own guest, with its own ID.

```js
const bytes = crypto.getRandomValues(new Uint8Array(32));
const guestToken = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
```

| Function            | Arguments                                 | Result                                                                                                                         |
| ------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `get_invitation`    | `event_slug`                              | One row with the invitation, `contributions_end_on`, `accepts_wishes`, `accepts_camera`, `accepts_gallery` and `photo_filters` |
| `join_event`        | `event_slug`, `guest_name`, `guest_token` | Nothing. Calling it again with the same secret updates the name, so it is safe to retry                                        |
| `get_guest_session` | `guest_token`                             | One row: `event_slug`, `guest_name`, `wishes_sent`, `photos_shared`, `session_ends_on`                                         |
| `send_wish`         | `guest_token`, `wish_id`, `wish_message`  | Nothing. The browser chooses the `wish_id`. Repeating the same wish with the same ID stores it once                            |

Anyone can call these, signed in or not. Guests cannot read or change any table. Couples read `mst_guest` (without the hash) and `trn_wish` for their own events only. Admins and the server key cannot read either table.

| Code in `details`                   | Status       | Meaning                                                                                     |
| ----------------------------------- | ------------ | ------------------------------------------------------------------------------------------- |
| `EVENT_NOT_FOUND`                   | `404`        | Unknown, draft, cancelled, completed or expired event. Guests cannot tell which             |
| `GUEST_SESSION_INVALID`             | `401`        | Unknown secret, or the event has closed. Discard the secret                                 |
| `UPLOAD_PERIOD_ENDED`               | `409`        | The contribution deadline has passed. Nobody new can join or send wishes                    |
| `WISHES_DISABLED`, `NOT_IN_PACKAGE` | `409`, `403` | The couple switched wishes off, or the package has none                                     |
| `TOKEN_IN_USE`, `WISH_ID_IN_USE`    | `409`        | Create a new secret for each event, and a new ID for each wish                              |
| `TOO_MANY_JOINS`, `TOO_MANY_WISHES` | `429`        | Over 1,000 new guests in an event within 10 minutes, or 10 wishes from one guest in an hour |

Invalid input returns `400` with code `22023`. Names have 1 to 40 characters on one line, and wishes 1 to 500.

- **Sessions end with the event:** after the last day of retention, or at once when an Admin cancels it. There is no shorter expiry, because a guest has no way to sign in again.
- **Use `POST`**, as `supabase.rpc` does by default. `GET` is refused for calls that act on a secret, because the secret would appear in URLs and logs.
- **Text is stored as written.** Escape names and wishes when showing them. Angular templates do this.

With the migrated local stack running:

```bash
node --test supabase/tests/guests.integration.test.mjs
```

The browser smoke test opens the guest pages and the couple's guest albums in headless Edge or Chrome, with a simulated camera. Keep `npm start` and `npx supabase functions serve` running in other terminals.

```bash
node --test supabase/tests/guest-browser.smoke.test.mjs
```

## Guest photos

Photos are private JPEG files in the `event-photo` bucket: `<event_id>/<media_id>/original` and `<event_id>/<media_id>/thumbnail`. The table `trn_media` has one row per photo. Design and reasons are in [DATABASE_DESIGN.md](DATABASE_DESIGN.md#6-media-lifecycle-and-storage). Videos, deleting and downloading are not built.

### Guests: the `guest-media` Edge Function

Send a `POST` to `/functions/v1/guest-media` with `action`, `guest_token` and the values below. No sign-in is needed, because the function checks the guest's secret on every call. It never accepts a file path.

| `action`  | Other values                                                                                                    | Result                                                                                            |
| --------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `reserve` | `media_id`, `source` (`camera` or `gallery`), `photo_filter`, `mime_type`, `size_bytes`, `thumbnail_size_bytes` | `status`, and for `original` and `thumbnail` a `path` and `token`, or `null` if that file arrived |
| `confirm` | `media_id`                                                                                                      | `status: "uploaded"`, after the function has checked the real files                               |
| `list`    | `before_media_id`, or nothing for the first page                                                                | `media`: up to 30 of the guest's own photos with links, newest first. `has_more`                  |

1. Choose a random UUID for the photo and call `reserve`.
2. `PUT` each file to `/storage/v1/object/upload/sign/event-photo/<path>?token=<token>` with its `Content-Type`.
3. Call `confirm`. The photo appears in albums only after this.

After a lost connection, repeat all steps with the **same ID and the same files**. Nothing is stored twice. Upload links last 2 hours, and view links 1 hour. Links in `list` are paths on the API address.

Errors have a JSON body with `code` and `message`:

| Code                                                  | Status              | Meaning                                                               |
| ----------------------------------------------------- | ------------------- | --------------------------------------------------------------------- |
| `GUEST_SESSION_INVALID`                               | `401`               | Unknown secret, or the event has closed                               |
| `UPLOAD_PERIOD_ENDED`, `UPLOADS_DISABLED`             | `409`               | The deadline has passed, or the couple switched uploads off           |
| `NOT_IN_PACKAGE`                                      | `403`               | The event does not include this source or filter                      |
| `UNSUPPORTED_TYPE`, `FILE_TOO_LARGE`                  | `415`, `413`        | Only JPEG up to 5 MB, with a thumbnail up to 200 KB                   |
| `ALBUM_FULL`                                          | `409`               | The photo does not fit in the event's storage                         |
| `TOO_MANY_UPLOADS`                                    | `429`               | 20 unfinished uploads, or 300 photos in an hour, from one guest       |
| `FILES_MISSING`, `RESERVATION_EXPIRED`                | `409`               | Start again from `reserve` with the same ID                           |
| `FILE_REJECTED`, `MEDIA_ID_IN_USE`                    | `422`, `409`        | The files are not what was reserved, or the ID is taken. Use a new ID |
| `MEDIA_NOT_FOUND`                                     | `404`               | The guest has no photo with this ID                                   |
| `INVALID_INPUT`, `METHOD_NOT_ALLOWED`, `SERVER_ERROR` | `400`, `405`, `500` | Missing or wrong values, not a `POST`, or a temporary problem         |

The function uses the server key to call `reserve_upload`, `find_guest_upload`, `confirm_upload` and `list_guest_media`. Browsers cannot call these directly.

### Couples

| Data              | Access                                                                                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Albums            | `list_guest_albums(target_event_id, page_limit, page_offset)`: `guest_id`, `guest_name`, `photo_count`, `video_count`, `preview_folders` (up to three) and `total_albums`. At most 100 per page |
| One guest's media | Select from `trn_media` by `event_id` and `guest_id`. Continue from the last `uploaded_at` and `id`                                                                                             |
| Files             | `storage.from('event-photo').createSignedUrls(...)` with `<storage_folder>/thumbnail` or `<storage_folder>/original`                                                                            |

Couples see only uploaded media of their own events, until retention ends. They cannot add, change or delete files. Admins cannot see media.

### Test photos

Start `npx supabase functions serve` first. Running it again is needed after a new function is added to `config.jsonc`.

```bash
node --test supabase/tests/media.integration.test.mjs
```
