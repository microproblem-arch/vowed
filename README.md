## Application routes

| Area                            | Routes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Public website                  | `/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Authentication                  | `/login`, `/login/code`, `/register`, `/reset-password`, and `/activate-account` for customer invitations                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Admin portal                    | `/admin` redirects to `/admin/bookings`. Other pages are `/admin/customers` (with `/admin/customers/:customerId` for details and `…/bookings`, `…/bookings/new` for event bookings), `/admin/bookings` (with `/admin/bookings/:requestId`), `/admin/packages` (with `/admin/packages/new` and `/admin/packages/:packageId`), `/admin/events` (with `/admin/events/:eventId`), `/admin/addons` (with `/admin/addons/new` and `/admin/addons/:addonId`) and `/admin/settings`. `/admin/dashboard` and `/admin/storage` redirect to the bookings until they show real data. |
| Couple portal                   | `/couple` redirects to `/couple/dashboard`. Account pages are `/couple/events`, `/couple/bookings` (with `/couple/bookings/new`) and `/couple/account`. Pages for the selected event are `/couple/event`, `/couple/invitation`, `/couple/album` (with `/couple/album/:eventId/:guestId`), `/couple/wishes`, `/couple/package` and `/couple/sharing`.                                                                                                                                                                                                                     |
| Invitation and guest experience | `/e/:eventSlug` is the invitation. The guest pages under it are `name`, `home`, `camera`, `gallery`, `upload`, `album`, `wish`, `thanks` and `uploads-closed`; all but `name` need the guest's name first. Try the samples `/e/najwa-farhan` (Bahasa Melayu) or `/e/amir-aisyah` (English). Published events open at the link from `publish_event`.                                                                                                                                                                                                                      |

The UI follows the approved design handoff in [design/vowed-ui](design/vowed-ui/README.md). The public homepage follows the handoff mock-up in the VOW-6 palette. Its enquiry button and footer open a WhatsApp chat with the number that an Admin enters at **Settings**. Its packages, add-ons and prices are the active ones in the database. The public homepage and guest demo are available without an account. The admin and couple portals share a responsive shell and require their matching account roles. The Admin customer pages use the [customer API](supabase/README.md#customer-management), the package pages use the [package table](supabase/README.md#packages), and the booking and event pages use the [booking and event functions](supabase/README.md#bookings-and-events). The Couple pages read and save the customer's own events. The Admin dashboard and storage pages only show sample data, so they have no route or link until their backend exists. Their components are kept. Unknown paths show a page-not-found view. An event link that is unknown, cancelled or expired shows that the event is not available. Static hosting must serve `index.html` for Angular routes so direct navigation and refresh work.

Guests see the invitation in the event's language (`language` on the event) and can switch between Bahasa Melayu and English; their choice is remembered in the browser. Guest text lives in [`guest-text.ts`](src/app/features/guest/guest-text.ts). The public website has the same switch and starts in English; its text lives in [`public-text.ts`](src/app/features/public/public-text.ts). Login and the portals are English only.

### Login and portal access

Follow the [local account provisioning guide](supabase/README.md#auth-and-portal-roles), then sign in at `/login` with a provisioned test account. Admin accounts land at `/admin/bookings` and couple accounts at `/couple/dashboard`.

The shared Supabase client handles session storage and refresh. Angular waits for the SDK's initial session event and checks the matching profile before opening a protected page. The current profile's database role determines the portal. Missing or invalid profiles and cross-role navigation are denied. PostgreSQL grants and Row Level Security enforce access to profile data. **Log out** asks for confirmation, clears the browser session, ends it on the server, and returns to `/login`. Other devices keep their sessions. [Supabase logout behavior](https://supabase.com/docs/reference/javascript/auth-signout)

The session is checked at the start, when the window becomes visible again, and after each portal navigation:

| Result of the check                                    | What the person sees                                                                                                                                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No answer within 15 seconds, or a server error         | **Connection problem** with **Try again**. Nobody is logged out. An open page is hidden and keeps its unsaved input, and no other portal page opens. It also retries when the browser is online again |
| Another account logged in, in the same browser profile | A notice with the name of that account. One profile holds one login, so use another browser or a private window for a second account                                                                  |
| Logged out, revoked, deactivated or deleted            | The login page                                                                                                                                                                                        |

**Codes by email:** `/login/code`, `/register` and `/reset-password` are one page with three purposes, [`AccountCodeComponent`](src/app/features/auth/account-code.component.ts). `/register` works only while Auth lets new customers sign up, which is on in the local setup only. An account whose registration stopped before the name was saved is sent to `/register`. The demo has none of these pages. A login that is still running is dropped when its page is left, and another account in the same browser is replaced only after a question.

Each check sends the token of the session that it verifies. The token in storage can still belong to the previous account for a moment after a login in another tab.

After a failed renewal, the Supabase client repeats that failure for a minute without asking Auth. **Try again** therefore reads the stored session through a short-lived second client, `CREATE_RETRY_CLIENT`. Use it for nothing else.

Run `npm test -- --watch=false` for the offline Auth and routing tests. Use the [local backend Auth test](supabase/README.md#test-auth-and-profile-permissions) for real credentials, sign-up without access, grants, and row isolation.

### Client design demo

`npm run build:demo` builds a demo of the whole app that needs no backend. Its login page has **View Couple demo** and **View Admin demo** buttons instead of the password form, and every page uses sample data. The Admin customer, package, booking and event pages use in-memory sample lists, so changes disappear on reload. The chosen portal lasts until the browser tab closes. Run it locally with `npm run start:demo`.

The demo build never connects to Supabase and grants no real access. The `demo` build configuration swaps in [`environment.demo.ts`](src/environments/environment.demo.ts) and [`demo-providers.demo.ts`](src/app/core/demo/demo-providers.demo.ts); the normal build ships none of the demo code. To host the demo on Cloudflare Pages, set the build command to `npm run build:demo` and the output directory to `dist/vowed/browser`. Do not use the demo build for the real site.

## Local Backend Development

### Prerequisites

- Node.js 26 and npm 11 are the verified toolchain. The repository declares npm 11.19.1.
- Docker Desktop with Docker running.
- The repository installs Angular CLI and Supabase CLI through npm.

### Start the backend and frontend

```bash
npm ci
npx supabase start
npm start
```

Angular serves the app at `http://localhost:4200` by default. Use `npx supabase status` in a separate terminal to inspect the backend. Run `npx supabase stop` when you finish working with it.

### Local services

| Service         | URL                    |
| --------------- | ---------------------- |
| Angular         | http://localhost:4200  |
| Supabase API    | http://127.0.0.1:54321 |
| PostgreSQL      | 127.0.0.1:54322        |
| Supabase Studio | http://127.0.0.1:54323 |
| Mailpit         | http://127.0.0.1:54324 |

The local backend uses PostgreSQL 17.12. See the [database migration workflow](supabase/README.md#sql-migrations) for schema changes and local seed data.

### Angular configuration

Angular CLI replaces [`environment.ts`](src/environments/environment.ts) with [`environment.development.ts`](src/environments/environment.development.ts) for `npm start` and development builds. The development file contains the local API URL and the verified local publishable key. If your stack reports a different key, copy the **Publishable** value from `npx supabase status` into that file. Development accepts HTTP or HTTPS on loopback addresses such as `localhost`, `127.0.0.1`, and `[::1]`. The address and scheme must match your Supabase listener. For local HTTPS, trust the certificate on the client running Angular or the live test.

`npm run build` uses the base configuration. `npm run build:staging` builds for the hosted staging project with the values in [`environment.staging.ts`](src/environments/environment.staging.ts). See [staging deployment](DEPLOYMENT_READINESS.md). For another hosted environment, add a named Angular build configuration with its own file replacement. Set `production: true` in that file and supply an HTTPS project URL on a non-loopback host and a publishable key. Each target gets its settings at build time, so changing a target's URL or key requires rebuilding. The base configuration deliberately has empty values. A feature that requests the client in an unconfigured build receives a configuration error.

`turnstileSiteKey` is the public key of the [security check](supabase/README.md#security-check-and-rate-limits) for logging in and registering. Development uses Cloudflare's test key, so it needs an internet connection. `npm run build:staging` refuses a test key.

Feature services can obtain the shared SDK client with `inject(SUPABASE_CLIENT)` from [`src/app/core/supabase/supabase-client.ts`](src/app/core/supabase/supabase-client.ts). Angular creates the client on first injection. For real events, the guest pages load the invitation, join guests and send wishes through the [guest API](supabase/README.md#guests-and-wishes). Photos go through the [guest photo API](supabase/README.md#guest-photos). Everything on the sample events stays in the browser.

### Connectivity, tests, and builds

```bash
npm test -- --watch=false
npm test -- --configuration supabase-local --watch=false
npx tsc --noEmit -p tsconfig.app.json
npx tsc --noEmit -p tsconfig.spec.json
npm run build
```

Start local Supabase before running the opt-in `supabase-local` test. The test injects the shared client and checks for HTTP `200` from the loopback Storage API's bucket-list endpoint. It can pass with zero visible buckets. If the request fails, check Docker and the API URL and publishable key in `npx supabase status`. The default test suite uses validation fixtures and runs without Docker.

### Security and known warnings

- Only the project URL and an `sb_publishable_` key belong in Angular. Keep Supabase secret keys, service-role JWTs, database passwords, and S3 credentials out of frontend files, commits, and shared logs. CLI status output can include privileged values. [Supabase API key guidance](https://supabase.com/docs/guides/getting-started/api-keys)
- Enforce access using database grants and Row Level Security. Keep database schema changes in SQL migrations and production customer data out of the local stack.
- Supabase may warn about Windows Docker analytics configuration. The Angular connectivity test exercises the Storage API.
