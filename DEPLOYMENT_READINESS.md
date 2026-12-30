# Vowed staging deployment

**27 December 2026. Status: Stage 1, booking references, and packages and service options are released to `vowed-staging` and accepted.** For the last one, P5 to P9 were not checked by hand. [Ended sessions and Admin access](#ended-sessions-and-admin-access-release) is released and accepted. Address: https://vowed-staging.pages.dev. The domain `vowed.duadara.com` still shows the demo.

## What is live today

| Address                   | Serves                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `vowed.duadara.com`       | The **production** deployment of the Cloudflare Pages project `vowed`. Demo build, from `dev` |
| `vowed-2q2.pages.dev`     | The same deployment                                                                           |
| `dev.vowed-2q2.pages.dev` | A preview of `dev`. Cloudflare builds a preview for pushed branches                           |

The live site changed when pull request #18 was merged into `dev`, while `main` did not change. The production branch of the project therefore appears to be `dev` now. Confirm it in Cloudflare.

The demo build has no backend. DNS for `duadara.com` is at Squarespace.

**The conflict:** staging wants an address that a production deployment uses. Keep that Pages project for the demo, because a merge there goes live at once.

## Plan

Use a second Pages project for staging. It keeps the demo untouched, and staging and production never share settings.

|                   | Demo (unchanged)      | Staging                   |
| ----------------- | --------------------- | ------------------------- |
| Pages project     | `vowed`               | `vowed-staging` (new)     |
| Production branch | `dev` (to confirm)    | `staging`                 |
| Build command     | `npm run build:demo`  | `npm run build:staging`   |
| Output folder     | `dist/vowed/browser`  | `dist/vowed/browser`      |
| Supabase          | None                  | `vowed-staging`           |
| Address           | `vowed-2q2.pages.dev` | `vowed-staging.pages.dev` |

The app needs **no environment variables** in Cloudflare. The staging URL and publishable key are in [`environment.staging.ts`](src/environments/environment.staging.ts). Set only the build variable `NODE_VERSION` to `26`, the version used to develop and test. Never add a Supabase secret key to Cloudflare.

In the new project, turn off preview deployments for other branches. A Pages project serves Angular routes after a refresh without extra settings.

## Booking references release (27 December 2026)

**Released to `vowed-staging`** from commit `f6f78ff`, both the database and the website. **Accepted on the same day:** the project owner did R1 to R8 by hand, and all passed.

| Check on staging                                                                                    | Result          |
| --------------------------------------------------------------------------------------------------- | --------------- |
| Backup of structure and data, outside the repository, before the migrations                         | Done            |
| The 3 bookings got `VWD-2026-000001` to `VWD-2026-000003`, in the order they were created           | Passed          |
| Bookings, add-ons, purchases, events, profiles, packages, media and history are identical to before | Passed          |
| Events without a booking                                                                            | None            |
| Only the database owner can use the number sequence                                                 | Passed          |
| Visitors cannot search bookings or read references                                                  | Passed          |
| The homepage and login open, and the portals ask for a login                                        | Passed          |
| Everything that needs a login: [R1 to R8](ACCEPTANCE_CHECKLIST.md#booking-references)               | Passed, by hand |

Two migrations, `20261227110000_booking_references.sql` and `20261227120000_restrict_booking_number_sequence.sql`, and the website. No function or Auth change.

1. Save a backup, as in the [Stage 1 steps](#steps). Count the bookings, purchases and events, and the events without a booking: `select count(*) from public.mst_event where booking_request_id is null`. Those events correctly show no booking reference.
2. Build the website first: `npm run build:staging`.
3. Apply the migrations. The website that is on staging keeps working with it. This was tested locally.
4. Before anyone makes a new booking, check the references. `bookings` must equal `refs` and the count from step 1, and `wrong_order` must be 0:

   ```sql
   select count(*) as bookings, count(distinct reference) as refs,
       count(*) filter (where booking_number <> expected) as wrong_order
   from (
       select reference, booking_number, row_number() over (order by created_at, id) as expected
       from public.trn_booking_request
   ) as numbered;
   ```

5. Deploy the website at once. Until then, the previous website refuses a booking reference typed as a payment reference with the wrong message, "No answer was received". No payment is recorded. Admins reload open booking pages. A page from before the migration answers "This booking was changed meanwhile" once.
6. Do the steps in [booking references](ACCEPTANCE_CHECKLIST.md#booking-references) by hand.

**To go back, deploy the previous website and keep the database.** Never drop the two columns, because adding them again gives bookings other references than customers were told. Correct database problems with a new migration. The rollback script of Stage 1 no longer fits a database with this migration.

## Ended sessions and Admin access release

**Released to `vowed-staging` on 27 December 2026** from commit `333f155`. The [manual steps](ACCEPTANCE_CHECKLIST.md#ended-sessions-and-admin-access) E1 to E9 passed. **Accepted by the project owner on 30 December.** One migration, `20261227170000`. The website, functions and Auth settings did not change.

| Check on staging                                                                                                                                                                                                            | Result   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Project `ncrykbpjsjkurmjbkcuk`, with exactly this migration pending                                                                                                                                                         | Passed   |
| Backup of structure and data, saved outside the repository, and **restored** into a temporary local database: all 15 compared tables had the same content. The migration was rehearsed on that copy, which was then deleted | Passed   |
| All 15 tables, with bookings, payments, events, customers and history, and the 5 logins are identical before and after                                                                                                      | Passed   |
| The 17 open Admin sessions keep Admin access. The same sessions, if they came from an email code, would not                                                                                                                 | Passed   |
| Sessions that no longer exist get no access, for Admins and customers                                                                                                                                                       | Passed   |
| The changed functions, their permissions and the row policies equal the tested local ones                                                                                                                                   | Passed   |
| Visitors cannot read bookings, services or history. The Admin functions refuse calls without a valid login. Sign-up is off                                                                                                  | Passed   |
| Homepage, login and protected pages, in headless Edge. The live website files are the same as before                                                                                                                        | Passed   |
| Pages after signing in, by hand                                                                                                                                                                                             | **Open** |

The session checks called the database rules with the details of the real sessions. No one was logged in or out.

**If something goes wrong,** stop and report it. [An emergency script](supabase/rollback/20261227_end_sessions_at_once.sql) exists and was tested locally. It brings the weaknesses back, so it is only run with the project owner's approval.

## Registration and codes release (planned)

**Not released, and not approved yet.** It contains Tasks 2 to 7 of the [registration plan](docs/superpowers/plans/2026-12-27-customer-accounts.md) and the fix for [lost logins](ACCEPTANCE_CHECKLIST.md#defect-logged-out). It goes to `vowed-staging` only. **Sign-up stays off.** Production, `dev`, `main` and the tag `stage-1-core-accepted` do not change.

| Part           | Change                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Database       | One migration, `20261230100000`. It adds a column and two functions, and booking then needs a verified email                               |
| Edge Functions | `create-customer`: a clearer message when an email is taken                                                                                |
| Website        | Login with a code, password reset, registration (shows that it is closed), the security check and the fix for lost logins                  |
| Auth settings  | Four email templates, code length, confirmed emails, recent login for a new password, and the security check. Set by hand in the dashboard |

### Needed from the project owner first

1. Approval of this release.
2. A Turnstile widget in your Cloudflare account, mode **Managed**, for the hostname `vowed-staging.pages.dev` only. Give the developer the **site key**, which is public. Paste the **secret key** yourself into the Supabase dashboard at step 7. Never send it, and never put it into Cloudflare Pages or the repository.

### Steps

The order matters. Each step is checked before the next one. **Stop and report at the first failure.**

1. **Check the start:** project `ncrykbpjsjkurmjbkcuk`, exactly one pending migration, sign-up off, and the website of commit `3c1f6f4`. Read all Auth settings and write down the current values.
2. **Back up** structure and data outside the repository, restore it into a temporary local database, and rehearse the migration there.
3. **Count accounts that would be affected,** and list them for the project owner before going on: accounts with a password but an unverified email, who could no longer log in after step 5, and customers with an unverified email, who could no longer send a booking after step 4.
4. **Database and function:** apply the migration, then deploy `create-customer`. The website that is live now keeps working with both.
5. **Auth settings without the security check:** the templates for sign-up, magic link and password reset, all with [`code.html`](supabase/templates/code.html) and the subject `Your Vowed code`; the template for changing the email address with [`email-change.html`](supabase/templates/email-change.html) and the subject `Your email address at Vowed`; codes of 8 digits, valid for 1 hour; confirm email on; secure password change on; one email a minute. The website that is live now uses none of these emails. Without the templates, the new website would send a link instead of a code.
6. **Website:** set the site key in [`environment.staging.ts`](src/environments/environment.staging.ts), build with `npm run build:staging`, and deploy. Log in once as Admin and once as a customer. Auth ignores the token while the check is off.
7. **Switch the security check on** in the dashboard: Authentication, Attack Protection, provider Turnstile, with the secret key. Test at once with direct calls: **no token and a made-up token must both be refused.** If the made-up token is accepted, a test key was entered. Then log in as Admin.
8. **Read the rate limits** in the dashboard and compare them with [the expected ones](supabase/README.md#security-check-and-rate-limits). Gmail also limits how many emails it sends.
9. **Compare** tables, permissions and policies with those from before. Then the project owner does [the first round](ACCEPTANCE_CHECKLIST.md#registration-and-codes).

### If something goes wrong

| Problem                              | What to do                                                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Nobody can log in after step 7       | Switch the security check off in the dashboard. It works again at once                                                           |
| The new website has a serious defect | **First switch the security check off,** because the previous website sends no token. Then restore the previous Pages deployment |
| Someone cannot log in after step 5   | Check whether their email is verified. An Admin can resend the invitation. Report it before changing the setting                 |
| The migration fails                  | It is applied completely or not at all. Report it                                                                                |
| The migration has a defect later     | Correct it with a new migration. The added column and functions do not disturb the previous website                              |

The checks of sessions and Admin access from the earlier release stay in place in every case.

### Sign-up on staging, after separate approval

Sign-up is a second decision, after the first round is accepted:

1. Check that the email for changing an address has no link or code, and read the public Auth settings. Emails must have to be confirmed (`mailer_autoconfirm` is `false`), otherwise **do not switch sign-up on**.
2. Switch sign-up on, and at once repeat the [planted password scenarios](supabase/README.md#registration) through direct calls, including simultaneous ones and a change of email address, with temporary email addresses. The local tests read codes from the local inbox, so a version for staging must still be written. **If a planted password works once, switch sign-up off and report it.**
3. The project owner does [the second round](ACCEPTANCE_CHECKLIST.md#registration-and-codes). Then switch sign-up off again.

**Before the public can register in production:** the approved email provider with a verified Dua Dara subdomain, a privacy notice approved by the client, the security check with its own production keys, and the authenticator app for Admins.

## Packages and service options release

**Released to `vowed-staging` on 27 December 2026** from commit `6c3cf2e`, both the database and the website. **Accepted by the project owner on the same day.** P5 to P9 were checked by automated tests only, not by hand on staging. Four migrations, `20261227130000` to `20261227160000`, and the website. No function or Auth change.

| Check on staging                                                                                                                                         | Result                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Project `ncrykbpjsjkurmjbkcuk`, with exactly the four migrations pending                                                                                 | Passed                                     |
| Backup of structure and data, saved outside the repository. It was not restored as a test                                                                | Saved                                      |
| Website built before the migrations, and the live files are from that build                                                                              | Passed                                     |
| The 4 bookings kept their reference, status, agreed package and price. Payments, purchases, events, storage, customers, photos and history are identical | Passed                                     |
| Visitors cannot read services, bookings or history. Sign-up is off                                                                                       | Passed                                     |
| Homepage on phone and desktop width, login and protected pages, in headless Edge                                                                         | Passed                                     |
| Pages after signing in, by hand                                                                                                                          | P1 to P4 and P10 passed. P5 to P9 not done |

After the website was live, SQL added the service "TEST Ice cream booth" (50 servings RM 300, 100 servings RM 450, 100 matcha servings RM 450) and "TEST Extra printed card" (RM 3, up to 100). They are active, so the staging homepage shows them. The history records them without an Admin.

The steps, for the next release of this kind:

1. Save a backup, and record the bookings, purchases and events to compare afterwards.
2. Apply the migrations. Compare: totals, references, statuses and events stay the same. Approved bookings stay payable.
3. Deploy the website from the same commit **at once**. Until then, the previous website works, but it cannot approve or confirm the payment of a booking whose package or add-ons are corrected after step 2. It has no confirmation for that, and shows "No answer was received". Nothing is recorded wrongly.
4. **Create services with options only after the new website is live.** The previous website lists options without their service, and lets a customer choose two of them, which the database refuses.
5. Do [P1 to P10](ACCEPTANCE_CHECKLIST.md#packages-and-service-options) by hand.

**To go back,** set all options to inactive and deploy the previous website. Keep the database, and correct problems with a new migration. Corrected bookings wait until the new website is back.

Rehearsed locally on 27 December: the previous website created a package and an add-on, sent, approved and paid a booking, and upgraded an event against the migrated database. On a restored copy of the backup, bookings from before the migrations were paid at their agreed totals after prices had changed.

## Photo frame fix on staging (28 December 2026)

**Released to `vowed-staging` from commit `3c1f6f4`, website only. Not accepted yet.** [F1 to F6](ACCEPTANCE_CHECKLIST.md#defect-photo-frame) on an iPhone and an Android phone are open. No migration, function, Auth or storage change.

Before the release, all 546 frontend tests passed. Afterwards, every live file matched the build, the pages for visitors opened without errors, and the stored photos and the migrations were identical.

**To go back,** publish the previous Cloudflare Pages deployment `c8260884`, from commit `6c3cf2e`, again. New camera photos then have no frame, and saved photos keep theirs.

## Stage 1 release on staging (27 December 2026)

**Released from commit `d471be3`. The website was updated from `25041c8` and then `8370b8c`. The core workflow is accepted.** The [remaining steps](ACCEPTANCE_CHECKLIST.md#still-to-verify) are required before production.

| Part                                              | Result                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Backup                                            | Structure and data saved outside the repository before the release                    |
| Migrations                                        | All six applied. No seed data                                                         |
| Website                                           | https://vowed-staging.pages.dev, built from the same commit before the migrations ran |
| Website update, same day                          | Adds the logo of the new invitation email. No database, function or booking change    |
| Function `payment`                                | Still there, and unused. Delete it only when approved (step 9)                        |
| Auth password rules, invitation email, publishing | Done. Publishing is on                                                                |
| WhatsApp number, add-ons                          | **Open.** None on staging yet. See step 7                                             |

| Check on staging                                                                                                                | Result                                                             |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Events, purchases, storage, profiles and logins are identical to before. The package only lost videos, and the test bank is off | Passed                                                             |
| The database structure equals the tested local one, except for a row-security helper that Supabase added earlier                | Passed                                                             |
| Visitors see active packages only, and cannot read other tables or confirm a payment                                            | Passed                                                             |
| All four functions refuse signed-out or invalid calls, and sign-up is refused                                                   | Passed                                                             |
| Homepage, protected pages, refused login and an unknown invitation, in headless Edge                                            | Passed                                                             |
| Booking to event: 29 checks with temporary accounts, in one transaction that was undone. All tables were identical afterwards   | Passed                                                             |
| Pages after signing in, by hand                                                                                                 | Core workflow passed. See the [checklist](ACCEPTANCE_CHECKLIST.md) |

The plan below is kept for the open steps and for the next release.

Everything in Stage 1 that can be tested without a production environment: manual payment, add-ons, WhatsApp links, real packages on the homepage, Bookings as the Admin start page, the publishing switch, stronger passwords, and no reuse of payments. Before it, `staging` was at `59cd455`.

The database and website must be released together, because neither works with the old version of the other.

### What changes

| Part           | Change                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Database       | Six migrations, in the order below. Staging was at `20261222170000`, with one event and no rebookings                                    |
| Edge Functions | Delete `payment`. `create-customer`, `resend-invitation` and `guest-media` did not change, so do not deploy them                         |
| Website        | New build of the Pages project `vowed-staging`. The build command, URL and publishable key stay the same, and there are no new variables |
| Auth           | Password rules, by hand in the dashboard. The Site URL is already right                                                                  |

| Migration        | Effect on existing records                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `20261225100000` | Ends open test payments, switches the test bank off, and adds the QR code and downloads to packages that lack them              |
| `20261225110000` | Adds add-ons, phone numbers and manual payment. Older unpaid bookings stay valid, without a phone number                        |
| `20261225120000` | Adds the business settings, without a WhatsApp number                                                                           |
| `20261225130000` | Removes videos from packages. Bookings and events that were sold with them keep them                                            |
| `20261225140000` | Pauses publishing until an Admin turns it on. Published invitations keep working                                                |
| `20261227100000` | Refuses the payment of a cancelled event for another booking. Existing purchases do not change. It needs `20261225110000` first |

### Before the release

- [x] The release plan is approved, and `vowed-manual-booking` is merged into `staging` and pushed.
- [ ] Email: **the provider is still an open decision.** Staging sends through a personal Gmail account for now, so invitations can reach any address. This is for testing only.

### Steps

1. From a clean checkout of `staging`, with `npm ci` done, check the target and the pending changes. The project must be `ncrykbpjsjkurmjbkcuk`, with exactly the six migrations above pending. Otherwise stop.

   ```bash
   npx supabase link --project-ref ncrykbpjsjkurmjbkcuk
   npx supabase migration list --remote
   npx supabase db push --remote --dry-run
   ```

2. Save a backup outside the repository. It contains customer details, so never commit or share it.

   ```bash
   npx supabase db dump --remote --file <private-folder>/staging-schema.sql
   npx supabase db dump --remote --data-only --use-copy --file <private-folder>/staging-data.sql
   ```

3. Build the website first, so a broken build stops the release before the database changes: `npm run build:staging`.
4. Apply the migrations: `npx supabase db push --remote`. Never add `--include-seed`. Each migration is applied completely or not at all. If one fails, the ones before it stay: go to [Rollback](#rollback).
5. Deploy the website at once:

   ```bash
   npx wrangler pages deploy dist/vowed/browser --project-name vowed-staging --branch staging
   ```

6. In the Supabase dashboard, set the password rules from the [Auth table](#3-set-up-auth-in-the-supabase-dashboard). Existing passwords keep working.
7. As an Admin, open **Settings**, turn publishing on and enter the WhatsApp number. Create the packages and add-ons. The homepage shows active ones to everyone at once.
8. Check that login, the homepage, **Bookings** and an existing invitation work. Then do the [acceptance checklist](ACCEPTANCE_CHECKLIST.md).
9. When the remaining steps have passed and the deletion is approved, delete the old function: `npx supabase functions delete payment`. Until then it only returns errors, and keeping it makes a rollback easier.

### Rollback

Prefer a correction with a new migration. Roll back only when staging is unusable and nobody has used the new version yet.

| Problem                                     | What to do                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The build fails, or step 1 shows a surprise | Stop. Nothing has changed                                                                                                                                                                  |
| A migration fails                           | The failed one left nothing behind. Correct it and run `db push` again. To go back instead, note which ones were applied. The script below only undoes all six, so ask the developer first |
| Only the website is wrong                   | Correct it and deploy again. The previous website does not work with the new database                                                                                                      |
| Everything must go back                     | Follow the steps below, in this order                                                                                                                                                      |

1. Run [`20261227_stage_1_release.sql`](supabase/rollback/20261227_stage_1_release.sql) in the SQL editor of `vowed-staging`. It keeps customers, bookings, events, purchases and history. It deletes add-ons, booking phone numbers and settings, and allows payments to be reused again.
2. Mark the migrations as undone:

   ```bash
   npx supabase migration repair 20261225100000 20261225110000 20261225120000 20261225130000 20261225140000 20261227100000 --status reverted --remote
   ```

3. In Cloudflare, open the project `vowed-staging`, **Deployments**, and roll back to the previous deployment.
4. If the function `payment` was deleted, deploy it again from commit `59cd455`: `npx supabase functions deploy payment --remote --use-api`.
5. To use the test bank again, set `allowed_server_url` of `mock_fpx` in `cfg_payment_provider` to the project URL.

**The script stops without changing anything once someone has saved an add-on or a setting,** because the old version does not know those history entries. After step 7 of the release, correct problems with a new migration. The backup is the last resort, and restoring it on the hosted project has not been tested.

The password rules can stay after a rollback. The old activation page asks for 6 characters, and then reports a weaker password as refused.

### Rehearsed locally on 27 December

On a separate, temporary Supabase stack. This was done before the release.

| Check                                                                                                                   | Result |
| ----------------------------------------------------------------------------------------------------------------------- | ------ |
| Upgrade from `20261222170000` with events, purchases, open bookings, test payments and a package with videos            | Passed |
| Events, purchases, revenue, bookings, storage, profiles and logins are identical after it                               | Passed |
| Afterwards, old passwords log in, the published invitation opens, and an old booking without a phone number can be paid | Passed |
| The rollback script restores the old structure exactly and keeps the records                                            | Passed |
| The rollback script refuses after an add-on was saved, and changes nothing                                              | Passed |
| A failing migration leaves nothing behind                                                                               | Passed |
| All 19 migrations and the seed file on an empty database, followed by all nine database suites                          | Passed |

## Production (planned)

Not configured. Production deployment needs separate approval.

- The intended address is `vowed.duadara.com`, and `vowed-staging.pages.dev` stays the staging address. Confirm both before changing DNS. This replaces the earlier plan to move `vowed.duadara.com` to staging.
- Production gets its own Supabase project, Pages project and build configuration.
- **Publishing stays off in production until Stage 2 of the [roadmap](PROJECT_CONTEXT.md#development-roadmap) is released.** Couples can prepare their event before that. A new database starts with publishing paused, and the database enforces it, so do nothing at setup. Turn it on at **Settings** only after Stage 2 is accepted. Never run the seed file there, because it turns publishing on.

## Booking to wedding release (23 December 2026)

Commit `55c933b`: Admin packages, bookings, simulated payments, Admin events and the Couple portal.

| Part       | Released                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------- |
| Migrations | `20261222135128`, `20261222150000` and `20261222170000`. No existing record was changed  |
| Functions  | `payment` (new), `create-customer` and `resend-invitation`. `guest-media` did not change |
| Test bank  | Switched on for the `vowed-staging` project URL only                                     |
| Website    | https://vowed-staging.pages.dev, built from the same commit                              |

| Check on staging                                                                                                                                         | Result                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Package, booking, approval, simulated payment, one event, setup, theme limit, publishing, guest and wish, in a database transaction that was rolled back | Passed                                  |
| The test bank refuses any other project URL, and a simulated payment adds no revenue                                                                     | Passed                                  |
| All four functions refuse signed-out or invalid calls                                                                                                    | Passed                                  |
| Public pages, refused login, protected pages and an unknown invitation in headless Edge. Requests went only to the website and `vowed-staging`           | Passed                                  |
| Pages after signing in, and a photo upload                                                                                                               | Not run. No test password was available |

**Manual test:** use the [acceptance checklist](ACCEPTANCE_CHECKLIST.md) for Stage 1.

## Customer accounts release (20 December 2026)

Commit `6e651c3`: migration `20261220135705`, the functions `create-customer` and `resend-invitation`, and the website at https://vowed-staging.pages.dev.

The Pages project `vowed-staging` is not connected to Git, so pushing `staging` does not deploy it. From a clean checkout of `staging`:

```bash
npm run build:staging
npx wrangler pages deploy dist/vowed/browser --project-name vowed-staging --branch staging
```

Status, resending, activation, deactivation and deletion were checked in the hosted database, in a transaction that was rolled back. Still to check with an Admin login and a real inbox:

- [ ] Existing customers show **Invitation sent** or **Activation unknown**.
- [ ] A new customer shows **Invitation sent**, and **Activated** after saving a password.
- [ ] Resending works after 5 minutes, and the old link stops working.
- [ ] A deactivated customer cannot log in, and can after reactivation.
- [ ] A customer without events or requests can be deleted.

## Steps

Do them in this order. The database, functions and website must come from the same commit.

### 1. Review the hosted database (done)

```bash
npx supabase login
npx supabase link --project-ref ncrykbpjsjkurmjbkcuk
npx supabase migration list --remote
npx supabase db push --remote --dry-run
```

Check that the project is `vowed-staging`, and that it holds only test data. Every remote migration must also exist in the repository. If one does not, stop and compare before pushing. **Never use `db reset` or `--include-seed` here.**

If `profiles` exists there, the migrations rename it to `mst_profile` and keep its rows. Until step 2 is complete, an older app or `create-customer` function cannot read profiles.

### 2. Deploy the database and functions (done)

```bash
npx supabase db push --remote
npx supabase functions deploy create-customer guest-media --remote --use-api
npx supabase migration list --remote
```

Both functions read `SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS`, which Supabase provides. The project needs its new API keys enabled, each with the name `default`. Do not add a secret key anywhere else.

### 3. Set up Auth in the Supabase dashboard

Do not run `supabase config push` from the repository, because its file holds local addresses. `npx supabase config diff --remote` only compares. The state below was read with it on 27 December.

| Setting                    | Value                                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Site URL                   | `https://vowed-staging.pages.dev` (done). Invitation links are built from it                                                                                                                          |
| Redirect URLs              | None needed. The invitation link is built from the Site URL                                                                                                                                           |
| Allow new users to sign up | Off (done)                                                                                                                                                                                            |
| Anonymous sign-ins         | Off (done). Guests do not use them                                                                                                                                                                    |
| Minimum password length    | 10 (done). Existing shorter passwords keep working                                                                                                                                                    |
| Password requirements      | Letters and digits (done)                                                                                                                                                                             |
| SMTP                       | A personal Gmail account for testing. The provider for production is still to be chosen                                                                                                               |
| Invite email               | Subject `Set up your Vowed account`, and the content of [`supabase/templates/invite.html`](supabase/templates/invite.html) (done). The logo loads from `/images/vowed-logo-email.png` on the Site URL |

Without the custom invite email, an invitation signs the customer in without asking for a password.

### 4. Create the first test accounts

1. In the `vowed-staging` dashboard, open **Authentication → Users → Add user → Create new user**. Create one user for each role, with **Auto Confirm User** on. Use new passwords, and keep them out of Git.
2. Put the two email addresses in this statement and run it in the SQL editor:

```sql
insert into public.mst_profile (user_id, full_name, role)
select users.id, account.full_name, account.role
from (
    values
        ('<admin-email>', 'Staging Admin', 'ADMIN'),
        ('<couple-email>', 'Staging Couple', 'COUPLE')
) as account (email, full_name, role)
join auth.users as users on users.email = lower(account.email)
where users.email_confirmed_at is not null
returning full_name, role;
```

It must return two rows. A missing row means that the email is wrong or the user is not confirmed.

### 5. Deploy the website

1. Done: the project URL and publishable key are set. Both are public values.
2. Done: the branch `staging` exists. Do not merge it into `main`.
3. Create the Pages project `vowed-staging` with the settings above, and test its `pages.dev` address.
4. Staging keeps its `pages.dev` address. See [Production](#production-planned) for `vowed.duadara.com`.

### 6. Check staging

- [ ] Admin and Couple can each log in, refresh, and log out.
- [ ] Each is refused in the other portal, and a visitor is sent to the login page.
- [ ] An Admin creates a customer. The email arrives, and the customer sets a password and opens the Couple portal.
- [ ] Browser requests go to the staging project only.
- [x] `guest-media` answers a `POST` of `{}` with `400`, and `create-customer` with `401`.

**To undo the website,** move the domain back to the project `vowed`, which keeps serving the demo. Database migrations are not undone. Correct them with a new migration.

## Verified on staging

| Check                                                                         | Result                   |
| ----------------------------------------------------------------------------- | ------------------------ |
| All nine migrations are recorded. Row-level security is on for all ten tables | Passed                   |
| No development packages, users or events were added                           | Passed                   |
| The photo bucket is private, and visitors have no direct access to any table  | Passed                   |
| Both functions are active and refuse invalid or signed-out requests           | Passed                   |
| Sign-up and anonymous sign-in are refused                                     | Passed                   |
| Admin and Couple login                                                        | Not run. It needs step 4 |

## Verified locally

| Check                                                                                    | Result               |
| ---------------------------------------------------------------------------------------- | -------------------- |
| Login, wrong password, refresh, logout and route protection for both roles, in a browser | Passed               |
| Creating a customer, the invitation email, activation, and logging in again              | Passed               |
| Staging build with placeholder settings. It contains no local address                    | Passed               |
| Staging build without settings                                                           | Refused, as intended |

## Known limits on staging

- The Admin dashboard and Storage monitoring show sample data, labelled as such. They are hidden, and Admins land on **Bookings**.
- Payments are only recorded, for testing. Do not record real payments there.
- Videos and album downloads are not built. No package can include videos, and the website does not mention either.
- There is no password recovery. An Admin can resend an invitation.
- Expired photos are hidden but not deleted.
