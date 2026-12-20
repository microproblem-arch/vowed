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

Supabase Auth owns email/password identities. Local configuration enables email sign-in and disables public signup. `public.mst_profile` has a `user_id` primary key referencing `auth.users.id`, a required non-blank `full_name`, a role constrained to `ADMIN` or `COUPLE`, and a `created_at` timestamp. One row per user is sufficient for portal access. The profile is removed when its Auth identity is deleted. Profile editing is outside the current workflow, so the table has no update timestamp.

Authenticated users have `SELECT` on `mst_profile`, and the RLS policy limits it to their own row. The anonymous role has no table access. Only trusted operators and server-side provisioning can write profiles. The database profile is the sole role source. Keep Supabase secret keys and service-role credentials outside Angular and shared logs. [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security)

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

The test reads the local CLI status in its Node process, verifies that the API URL is loopback, and uses the local secret key to provision and remove disposable test users. Its checks use the public key and actual Auth sessions to verify login, signup denial, own-profile reads, row isolation, and mutation denial. Database constraint checks use the trusted client. The temporary accounts and credentials are generated per run.

Hosted projects need their own Auth configuration and the same migrations before enabling portal access. Password recovery and production account provisioning are outside this workflow.

## Customer management

A customer is a `COUPLE` profile linked to a Supabase Auth identity. The profile owns the name and application role. Auth owns the email. Customer responses join those values at read time. A database role check reads the caller's own profile, and the customer RPCs expose only the customer fields listed below. Existing own-profile access stays on the `mst_profile` table.

### API contract

Each operation requires an Admin's signed-in Supabase access token. Set `apikey` to the project's publishable key, `Authorization` to `Bearer <admin-access-token>`, and `Content-Type` to `application/json`. Use `POST` with these paths and bodies in Insomnia. For the local stack, the base URL is `http://127.0.0.1:54321`.

| Operation   | Path                            | Example JSON body                                                         | Success                                          |
| ----------- | ------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------ |
| Create      | `/functions/v1/create-customer` | `{"email":"couple@example.test","full_name":"Sample Couple"}`             | `201`, customer object plus `invitation_status`  |
| List        | `/rest/v1/rpc/list_customers`   | `{"page_limit":25,"page_offset":0}`                                       | `200`, array of customer objects, newest first   |
| Detail      | `/rest/v1/rpc/get_customer`     | `{"customer_id":"<customer-uuid>"}`                                       | `200`, one-element array                         |
| Update name | `/rest/v1/rpc/update_customer`  | `{"customer_id":"<customer-uuid>","new_full_name":"Updated Couple Name"}` | `200`, one-element array with the updated record |

A customer object has `user_id`, `email`, `full_name`, and `created_at`. Names are trimmed and must contain 1–120 characters. Creation accepts an email address of at most 254 characters, trims it, and normalizes case. An existing Auth identity produces `409`, even if it has no customer profile. List requests accept 1–100 rows with a nonnegative offset and default to 25 rows from the start. Updates accept only the name. Email changes require a separate Auth workflow.

The Edge Function returns `code` and `message` on errors. PostgREST RPC errors also include its standard `details` and `hint` fields.

| Status | Meaning                                                                                             |
| ------ | --------------------------------------------------------------------------------------------------- |
| `400`  | Invalid input, UUID, name, or pagination                                                            |
| `401`  | Missing or invalid user session                                                                     |
| `403`  | Signed-in caller lacks Admin access                                                                 |
| `404`  | Customer unavailable or RPC arguments do not match the operation                                    |
| `405`  | Unsupported method on the function                                                                  |
| `409`  | Email is already attached to an Auth identity                                                       |
| `502`  | Auth unavailable, Auth creation failed, or profile creation failed and the new identity was removed |
| `500`  | Unexpected failure or provisioning state requiring review                                           |

### Provisioning and activation

The Edge Function verifies the caller's session with Auth and checks their database role before using its server-side credentials. Auth creates an unconfirmed identity, and the function writes a `COUPLE` profile. Only then does Auth send the invitation. The API returns `invitation_status: "invited"` when Auth accepts the send, or `"pending"` when the saved account needs a trusted operator to retry sending the invitation.

Auth creation and profile writes are separate operations. The function uses a server-generated ID to identify this request's identity. If a profile write fails, it checks whether the expected profile was saved before attempting compensation. It removes only the new identity when it can confirm that the profile is absent. An uncertain or failed cleanup returns `PROVISIONING_REVIEW_REQUIRED` with a request ID for operator reconciliation. Treat that result as a review item before retrying. [Supabase Auth invitations](https://supabase.com/docs/guides/auth/users)

Local invitations are delivered to Mailpit at `http://127.0.0.1:54324`. [Supabase Admin invite API](https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail)

### Account activation

The invite template in [`templates/invite.html`](templates/invite.html) links to the app's `/activate-account?token_hash=…&type=invite` page, built from the Auth Site URL. Opening the link does not use up the invitation. The page exchanges the token with `verifyOtp` only when the customer submits a new password, so email scanners that open links cannot consume it. It then sets the password with `updateUser` and opens the Couple portal. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

- Auth rejects an unknown, expired or already-used token with `otp_expired`. Each invitation works once, until `auth.email.otp_expiry` passes.
- Password rules come from `auth.minimum_password_length` and `auth.password_requirements`. Auth also rejects passwords longer than 72 bytes. The page mirrors the local minimum, and Auth remains the authority.
- Only a `COUPLE` profile is activated. Any other account's session is discarded before a password is set. A browser that already has a session must log out before activating an invitation.
- The invitation session stays in memory on the activation page, so a login in another tab cannot redirect the password change to another account. The browser is signed in only after the password is saved.
- Before activation, an invited identity has no password and cannot sign in. Whoever holds the invitation link can open a session for that account, which is the same trust Auth's invite links already rely on.

Template and Site URL changes take effect after `npx supabase stop` and `npx supabase start`, which keep local data. Invitations sent before the change still use Auth's default link, which signs the customer in without setting a password. Send those customers a new invitation once a resend workflow exists.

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

`cfg_package` holds what Dua Dara sells: price and promotion, features, themes, photo filters, upload and retention days, and internal storage. Media quality, file sizes and the 30-second video limit are application settings, so they have no columns. There are no photo, video or guest limits. The reasons are in [DATABASE_DESIGN.md](DATABASE_DESIGN.md).

| Caller   | Operation                            | Rules                                                                                              |
| -------- | ------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Anyone   | `rpc('list_public_packages')`        | Active packages in display order. Promotion fields are `null` unless it is running. Omits storage  |
| Admin    | Select, insert, update `cfg_package` | New packages start as `hidden`. Invalid values return `23514`, and a repeated name returns `23505` |
| Couple   | None on the table                    | Reads return no rows, updates change none, and inserts return `42501`                              |
| Everyone | Delete                               | Not allowed. Set `status` to `inactive` instead                                                    |

- Video is the `video` feature. It also needs `camera` or `gallery_upload`.
- `aud_activity_log` records each new or changed package with the Admin and the values before and after. The API cannot read or change it.
- Package changes never affect sold events, because each event has its own copy of the values.

With the migrated local stack running:

```bash
node --test supabase/tests/packages.integration.test.mjs
```

## Bookings and events

| Table                 | Holds                                                               | Couple                             | Admin                            |
| --------------------- | ------------------------------------------------------------------- | ---------------------------------- | -------------------------------- |
| `trn_booking_request` | What a couple asked for, and the package if they chose one          | Reads own, sends new               | Reads all                        |
| `mst_event`           | Event details, invitation and the entitlements in effect            | Reads own, edits invitation fields | Reads all                        |
| `trn_event_purchase`  | Each confirmed payment, with a copy of what the event then included | No rows                            | Reads all                        |
| `cfg_event_storage`   | Storage ceiling and internal note                                   | No rows                            | Reads all, edits `internal_note` |

Visitors and the server key have no access to these tables. Nobody can delete from them through the API.

| Caller | Function                   | Result                                                                                                                                                                                                                                               |
| ------ | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin  | `create_booking`           | Returns the new event ID. Copies the package onto a draft event, records the purchase and closes the request if one is given. The package must match the one on the request. `replaced_event_id` names the cancelled event that a rebooking replaces |
| Admin  | `upgrade_event`            | Adds a paid purchase and raises the event's entitlements, before or after publishing                                                                                                                                                                 |
| Admin  | `extend_event`             | Gives more upload days, retention days or storage without a payment. Needs a reason. Values left out stay the same                                                                                                                                   |
| Admin  | `update_event_date`        | Moves the event. Needs a reason and a date from today onwards. See [deadlines](#deadlines-when-an-event-moves)                                                                                                                                       |
| Admin  | `cancel_event`             | Cancels a draft or published event for good. Needs a reason                                                                                                                                                                                          |
| Admin  | `correct_request_package`  | Changes the package on a submitted request, before the purchase is confirmed                                                                                                                                                                         |
| Admin  | `decline_booking_request`  | Closes a submitted request                                                                                                                                                                                                                           |
| Couple | `withdraw_booking_request` | Closes their own submitted request                                                                                                                                                                                                                   |
| Couple | `publish_event`            | Returns the link name. Needs names, start time, venue, theme and welcome message. Publishing again returns the same name                                                                                                                             |

Calling an Admin function without the Admin role returns `42501`. Other errors have a stable code in `details`: `EVENT_NOT_FOUND`, `CUSTOMER_NOT_FOUND`, `EVENT_COMPLETED`, `EVENT_CANCELLED`, `PACKAGE_UNAVAILABLE`, `PACKAGE_NOT_REQUESTED`, `REPLACEMENT_REQUIRED`, `EVENT_NOT_REPLACEABLE`, `DUPLICATE_BOOKING`, `REQUEST_NOT_OPEN`, `NOTHING_TO_UPGRADE`, `NOTHING_TO_CHANGE`, `CANNOT_REDUCE`, `EVENT_NOT_READY` and `UPLOAD_PERIOD_ENDED`. Invalid values return `23514` or `22023`.

- **Upgrades only add.** Each value keeps the better of the event and the new package, and features, themes and filters are combined. There are no downgrades or refunds.
- **Purchases never change.** After a purchase, fix a wrong package with `upgrade_event`, or with `cancel_event` and a new booking. The old request stays linked to the cancelled event, so book without it.
- **Revenue:** read `revenue_purchase`, never `trn_event_purchase`. Rebooking with the payment reference of a cancelled event requires `replaced_event_id`, and the view then leaves out the replaced purchases. `paid_amount_sen` is everything paid for the new event, including what was paid before. A cancelled event that was not replaced still counts, because refunds are handled outside Vowed.
- **Cancelling** closes the event to guests and stops all edits, upgrades and publishing. The couple and Admin can still read it, and its purchases and history stay. It refunds nothing, deletes nothing, and cannot be undone.
- **Dates** follow Malaysian time. Uploads and retention count from the event date.
- `aud_activity_log` records bookings, package corrections, upgrades, extensions, date changes, publishing and cancellations.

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

A session that is already open keeps working until its access token expires, at most one hour with the current settings.

### Run the events tests

With the migrated local stack running:

```bash
node --test supabase/tests/events.integration.test.mjs
```

## Guests and wishes

The guest pages at `/e/:eventSlug` use these functions through [`supabase-guest-api.service.ts`](../src/app/features/guest/supabase-guest-api.service.ts). There are no media uploads yet. QR codes will contain the event link, so they need nothing here.

A guest has no account. The browser creates a random secret for one event, keeps it in `localStorage`, and sends it with every call. Only its SHA-256 hash is stored. Names are not verified and need not be unique: each secret is its own guest, with its own ID.

```js
const bytes = crypto.getRandomValues(new Uint8Array(32));
const guestToken = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
```

| Function            | Arguments                                 | Result                                                                                              |
| ------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `get_invitation`    | `event_slug`                              | One row with the invitation, `contributions_end_on` and `accepts_wishes`                            |
| `join_event`        | `event_slug`, `guest_name`, `guest_token` | Nothing. Calling it again with the same secret updates the name, so it is safe to retry             |
| `get_guest_session` | `guest_token`                             | One row: `event_slug`, `guest_name`, `wishes_sent`, `session_ends_on`                               |
| `send_wish`         | `guest_token`, `wish_id`, `wish_message`  | Nothing. The browser chooses the `wish_id`. Repeating the same wish with the same ID stores it once |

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

The browser smoke test opens the guest pages in headless Edge or Chrome. Keep `npm start` running in another terminal.

```bash
node --test supabase/tests/guest-browser.smoke.test.mjs
```
