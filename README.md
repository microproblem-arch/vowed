## Application routes

| Area                            | Routes                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Public website                  | `/`                                                                                                                                        |
| Authentication layout           | `/login`                                                                                                                                   |
| Admin portal                    | `/admin` redirects to `/admin/dashboard`. Other pages are `/admin/customers`, `/admin/events`, `/admin/storage`, and `/admin/settings`.    |
| Couple portal                   | `/couple` redirects to `/couple/dashboard`. Other pages are `/couple/event`, `/couple/album`, `/couple/wishes`, and `/couple/downloads`.   |
| Invitation and guest experience | `/e/:eventSlug`, `/e/:eventSlug/guest`, and the guest subpages `gallery`, `album`, and `wishes`. Try `/e/najwa-farhan/guest` for the demo. |

The public homepage uses Vowed’s existing artwork and the palette in the VOW-6 brief. Its enquiry section shows WhatsApp as pending contact configuration. The admin and couple routes share a responsive shell and display layout previews. Account sign-in and role enforcement are planned for VOW-7. Unknown paths show a page-not-found view. Static hosting must serve `index.html` for Angular routes so direct navigation and refresh work.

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

`npm run build` uses the base configuration. For a hosted environment such as `vowed-staging`, add a named Angular build configuration with its own file replacement. Set `production: true` in that file and supply an HTTPS project URL on a non-loopback host and a publishable key. Each target gets its settings at build time, so changing a target's URL or key requires rebuilding. The base configuration deliberately has empty values. A feature that requests the client in an unconfigured build receives a configuration error.

Feature services can obtain the shared SDK client with `inject(SUPABASE_CLIENT)` from [`src/app/core/supabase/supabase-client.ts`](src/app/core/supabase/supabase-client.ts). Angular creates the client on first injection. The invitation and guest features still use preview data and browser-local state.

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
