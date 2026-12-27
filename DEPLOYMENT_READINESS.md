# Vowed staging deployment

**23 December 2026. Status: the database, functions and website are on `vowed-staging`,** at https://vowed-staging.pages.dev. The domain `vowed.duadara.com` still shows the demo.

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

## Next release: manual payment, add-ons and WhatsApp (not deployed)

Built and tested locally on the branch `vowed-manual-booking`. **Staging still has the simulated FPX bank.** Deploy only after approval, all parts from the same commit, because the old website cannot work with the new database:

1. Apply `20261225100000`, `20261225110000`, `20261225120000`, `20261225130000` and `20261225140000`. They end open test payments, switch the test bank off, and add the QR code and downloads to packages that lack them. `20261225130000` removes videos from every package. `20261225140000` pauses publishing. Bookings, events and purchases stay.
2. Deploy the website.
3. Delete the old function: `npx supabase functions delete payment`.
4. As an Admin, open **Settings** and **turn publishing on**, because the migration pauses it and staging needs it for testing.
5. Enter the WhatsApp number there. Then create the packages and add-ons, and make them active. The homepage shows them to everyone at once, so enter approved prices only. The seed file never runs on staging.
6. On a phone and a computer, open the WhatsApp links on the homepage and on a booking. Check that they reach the business account with the message filled in.

An unpaid booking from before this release has no phone number. An Admin adds one with **Correct details**.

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

**Before testing:** staging has no packages. An Admin creates one first.

### Manual test

Use an iPhone with Safari and an Android phone with Chrome for the guest steps.

- [ ] Admin: log in, open **Packages**, and create an active package with all features except video.
- [ ] Couple: log in, and see that there are no events. Send a booking.
- [ ] Admin: approve the booking.
- [ ] Admin: confirm the full payment.
- [ ] Couple: **Set up your event**.
- [ ] Couple: save the event details, choose a theme, write a welcome message and publish.
- [ ] Phone: scan the QR code, join with a name, and send a wish.
- [ ] Phone: take one photo and choose one from the gallery. Both upload.
- [ ] Couple: see the photos in **Guest album** and the wish in **Guest wishes**.
- [ ] Couple: change the welcome message. The same link shows the new text.
- [ ] Couple: switch photos off in **Guest sharing**. The phone no longer offers them after a refresh.
- [ ] Phone: open the link inside WhatsApp.
- [ ] Admin: cancel the event. The link shows that it is not available.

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

Do not run `supabase config push` from the repository, because its file holds local addresses. Sign-up and anonymous sign-ins are already off. The other rows are open.

| Setting                    | Value                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Site URL                   | `https://vowed.duadara.com`. Use the `pages.dev` address until the domain moves           |
| Redirect URLs              | None needed. The invitation link is built from the Site URL                               |
| Allow new users to sign up | Off (done)                                                                                |
| Anonymous sign-ins         | Off (done). Guests do not use them                                                        |
| Minimum password length    | At least 8. The address is public                                                         |
| SMTP                       | A custom provider. The built-in one sends only to the project's own team                  |
| Invite email               | Subject and content of [`supabase/templates/invite.html`](supabase/templates/invite.html) |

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

- The Admin dashboard and Storage monitoring show sample data, labelled as such. The next release hides both, and Admins land on **Bookings**.
- Payments are simulated until the next release above. Do not record real payments there.
- Videos and album downloads are not built. After the next release no package can include videos, and the website does not mention either.
- There is no password recovery. An Admin can resend an invitation.
- Expired photos are hidden but not deleted.
