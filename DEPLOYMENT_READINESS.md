# Vowed staging deployment

**Reviewed 20 December 2026. Status: prepared, not deployed.** The steps below need access to Supabase, Cloudflare and the DNS of `duadara.com`.

## What is live today

| Address                   | Serves                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `vowed.duadara.com`       | The **production** deployment of the Cloudflare Pages project `vowed`, built from `main`. Demo build |
| `vowed-2q2.pages.dev`     | The same deployment                                                                                  |
| `dev.vowed-2q2.pages.dev` | A preview of `dev`. Cloudflare builds a preview for pushed branches                                  |

The demo build has no backend. DNS for `duadara.com` is at Squarespace.

**The conflict:** staging wants an address that a production deployment uses. Do not point that Pages project at staging, because it builds from `main`.

## Plan

Use a second Pages project for staging. It keeps `main` and the demo untouched, and staging and production never share settings.

|                   | Demo (unchanged)      | Staging                                        |
| ----------------- | --------------------- | ---------------------------------------------- |
| Pages project     | `vowed`               | `vowed-staging` (new)                          |
| Production branch | `main`                | `staging`                                      |
| Build command     | `npm run build:demo`  | `npm run build:staging`                        |
| Output folder     | `dist/vowed/browser`  | `dist/vowed/browser`                           |
| Supabase          | None                  | `vowed-staging`                                |
| Address           | `vowed-2q2.pages.dev` | `vowed.duadara.com`, once the move is approved |

The app needs **no environment variables** in Cloudflare. The staging URL and publishable key are in [`environment.staging.ts`](src/environments/environment.staging.ts). Set only the build variable `NODE_VERSION` to `26`, the version used to develop and test. Never add a Supabase secret key to Cloudflare.

In the new project, turn off preview deployments for other branches. A Pages project serves Angular routes after a refresh without extra settings.

## Steps

Do them in this order. The database, functions and website must come from the same commit.

### 1. Review the hosted database

```bash
npx supabase login
npx supabase link --project-ref ncrykbpjsjkurmjbkcuk
npx supabase migration list --remote
npx supabase db push --remote --dry-run
```

Check that the project is `vowed-staging`, and that it holds only test data. Every remote migration must also exist in the repository. If one does not, stop and compare before pushing. **Never use `db reset` or `--include-seed` here.**

If `profiles` exists there, the migrations rename it to `mst_profile` and keep its rows. Until step 2 is complete, an older app or `create-customer` function cannot read profiles.

### 2. Deploy the database and functions

```bash
npx supabase db push --remote
npx supabase functions deploy create-customer guest-media --remote --use-api
npx supabase migration list --remote
```

Both functions read `SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS`, which Supabase provides. The project needs its new API keys enabled, each with the name `default`. Do not add a secret key anywhere else.

### 3. Set up Auth in the Supabase dashboard

Do not use `supabase config push`, because the file in the repository holds local addresses.

| Setting                    | Value                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Site URL                   | `https://vowed.duadara.com`. Use the `pages.dev` address until the domain moves           |
| Redirect URLs              | None needed. The invitation link is built from the Site URL                               |
| Allow new users to sign up | Off                                                                                       |
| Anonymous sign-ins         | Off. Guests do not use them                                                               |
| Minimum password length    | At least 8. The address is public                                                         |
| SMTP                       | A custom provider. The built-in one sends only to the project's own team                  |
| Invite email               | Subject and content of [`supabase/templates/invite.html`](supabase/templates/invite.html) |

Without the custom invite email, an invitation signs the customer in without asking for a password.

### 4. Create the first test accounts

Create two confirmed users under **Authentication → Users**, then add their profiles in the SQL editor. The statement is in the [local account guide](supabase/README.md#provision-local-accounts). Use new passwords, and keep them out of Git.

### 5. Deploy the website

1. Done: the project URL and publishable key are set. Both are public values.
2. Done: the branch `staging` exists. Do not merge it into `main`.
3. Create the Pages project `vowed-staging` with the settings above, and test its `pages.dev` address.
4. After approval, remove `vowed.duadara.com` from the project `vowed`, add it to `vowed-staging`, and change the `vowed` CNAME at Squarespace to the new `pages.dev` address. Expect a short interruption.
5. Change the Site URL to `https://vowed.duadara.com`. Invitations sent earlier keep the old address.

### 6. Check staging

- [ ] Admin and Couple can each log in, refresh, and log out.
- [ ] Each is refused in the other portal, and a visitor is sent to the login page.
- [ ] An Admin creates a customer. The email arrives, and the customer sets a password and opens the Couple portal.
- [ ] Browser requests go to the staging project only.
- [ ] `guest-media` answers a `POST` of `{}` with `400`, and `create-customer` with `401`.

**To undo the website,** move the domain back to the project `vowed`, which keeps serving the demo. Database migrations are not undone. Correct them with a new migration.

## Verified locally

| Check                                                                                    | Result               |
| ---------------------------------------------------------------------------------------- | -------------------- |
| Login, wrong password, refresh, logout and route protection for both roles, in a browser | Passed               |
| Creating a customer, the invitation email, activation, and logging in again              | Passed               |
| Staging build with placeholder settings. It contains no local address                    | Passed               |
| Staging build without settings                                                           | Refused, as intended |

## Known limits on staging

- There are no screens to book or publish an event, so real guest links must be created through the API or SQL.
- Most Admin and Couple pages show sample data, labelled as such. Customers, account activation, guest pages and the Guest album are real.
- There is no password recovery and no way to resend an invitation.
- Expired photos are hidden but not deleted.
