# Vowed — Project Context

Business and product context for Vowed. Engineering rules are in [AGENTS.md](AGENTS.md), setup in [README.md](README.md), backend architecture and API contracts in [supabase/README.md](supabase/README.md), and tickets in Kaneo. The repository is the authority on what is implemented.

Status labels used below:

- **Implemented**: built and in the repository.
- **MVP baseline**: the current MVP planning requirement, not yet built.
- **Approved**: a confirmed decision. It may not be built yet.
- **Partly built**: some of it works, usually only in the local database. The entry says what is missing.
- **Proposed**: the intended direction, pending client confirmation.
- **Open decision**: unresolved. Do not invent values for these.

## Current state

Snapshot from 20 December 2026. Check it against `git status`, `git log` and `npx supabase migration list`, then update it when the work moves on.

**Branch:** `vowed-database-foundation`. The events checkpoint was pushed and merged into `dev` and `main` in pull requests #16 and #17. The later commits are local. It was renamed from `vowed-ui-integration`, which was merged into `dev` in pull request #15.

| Commit    | Contents                                                        |
| --------- | --------------------------------------------------------------- |
| `1674b49` | Renames `profiles` to `mst_profile`                             |
| `39774cd` | Packages, their change history, and development sample packages |
| `4a6e2c4` | Approved product direction and database design                  |
| `f204e2d` | Events migration, as a conditionally approved checkpoint        |
| `ecfc1fd` | The reviewed business rules for events, as a forward migration  |
| `7b26565` | Guests and wishes in the database                               |

The later commits link rebookings to cancelled events and connect the guest pages to the database. The events rules and guest session design are **approved**.

**Database:** all eight migrations are applied to the local database only. Nothing from this branch is on staging or production. The local database has the three sample packages and no events.

**Last test results**, on the local Supabase stack:

| Check                                                                                     | Result                    |
| ----------------------------------------------------------------------------------------- | ------------------------- |
| Events, guests, packages, customers and profiles integration suites                       | 55 of 55 passed           |
| Guest pages in headless Edge, against local Supabase                                      | 12 of 12 scenarios passed |
| Angular tests                                                                             | 195 of 195 passed         |
| All eight migrations replayed on an empty database                                        | No differences            |
| Browser check of sign-in, customer creation and activation, before the packages migration | 11 of 11 passed           |

**Next steps**

1. Review the guest pages on real phones.
2. Build media: uploads, then the [guest albums](supabase/DATABASE_DESIGN.md#guest-albums).
3. Build retention and cleanup. The order and drafts are in the [migration sequence](supabase/DATABASE_DESIGN.md#migration-sequence). Ask before running `db reset`, because it erases local data.

**Known issues**

- **Photos on real events are a preview.** Guests can open the camera and album, but photos stay in their browser, and a note says so. Do not invite real guests before uploads exist.
- **Only the guest pages use the event tables.** Admin and Couple pages still show sample data, including photos per guest, guest capacity and retention in months.
- **Filters are probably not saved on iPhones,** because Safari keeps canvas filters off by default. Confirm on a real iPhone.
- **Gallery photos are not resized or compressed yet.**
- **Release `mst_profile` as one change.** The migration, the Angular app and the `create-customer` function must go out together, or sign-in fails.
- **Customer tests need the function server running.** Run `npx supabase functions serve` and wait until a `POST` to `create-customer` returns `401`. Starting it restarts the local gateway, which can fail tests that are already running.
- **The sample packages were loaded directly.** Loading them through a full `db reset` has not been tested.

## Product overview

Vowed is a wedding guest photography and digital memory platform built commercially for Dua Dara. Guests open an event's invitation link or QR code in their phone browser, enter their name and contribute photographs, written wishes and, where the package includes it, short videos. They need no app and no conventional account. Couples then browse and download what their guests contributed.

Vowed is a reusable platform for many customers and many events, not a one-off wedding website. The development budget is limited, so prioritise commercially usable functionality, security, maintainability and low infrastructure cost. Commercial terms of the engagement are kept outside the repository.

## Business objectives

- Provide a digital wedding guest experience.
- Collect wedding photographs and written wishes.
- Let the business onboard and manage customers.
- Let customers manage multiple wedding events.
- Provide event-specific invitation links and QR codes.
- Provide secure access to wedding memories.
- Establish a sustainable storage and bandwidth model.
- Build a reusable platform that can support business growth.

## User roles

| Role                  | Who                                          | Responsibilities                                                                                                                                                    |
| --------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin**             | The business owner or an authorised operator | Create and manage customers and their access; manage event entitlements; monitor events; allocate and monitor storage; manage business settings                     |
| **Couple / Customer** | The paying customer                          | Activate their invited account; sign in; manage their events; configure invitation details and approved themes; publish eligible events; view and download memories |
| **Guest**             | A wedding attendee                           | Open an event by link or QR code; enter their name; capture or select photos; apply supported filters; upload; view their own photos; submit wishes                 |

A customer account is reused across all of that customer's events. Admin and Couple sign in with email and password, and each account's role comes only from its database profile. Guests have no email/password account. Their identity is scoped to one event.

**Implemented:** Admin and Couple roles, sign-in and role-based portal access. Public signup is disabled.

## Customer onboarding workflow

**Proposed: hybrid self-service.** Manual onboarding by an Admin is the current implementation direction.

1. The customer contacts Dua Dara.
2. An Admin discusses the customer's requirements.
3. The Admin manually verifies the booking and payment.
4. The Admin creates the customer's account, which sends an invitation.
5. The customer activates their account.
6. The Admin assigns event entitlement and storage allocation.
7. The customer creates and configures an event.
8. The customer publishes the event when it is eligible.
9. Guests open the invitation.
10. Guests upload photographs and wishes.
11. The customer retrieves their wedding memories.

**Implemented:** steps 4 and 5. An Admin creates a customer with an email and name. Vowed creates the account with the Couple role and emails an invitation. A failed invitation leaves a saved account whose invitation needs follow-up. The customer opens the invitation link, sets a password and lands in the Couple portal.

**Implemented, guest pages:** opening a real invitation, joining with a name, returning as the same guest and sending a wish (parts of steps 9 and 10).

**Database only, no screens:** booking an event with its package and storage (step 6), editing invitation details, and publishing (parts of steps 7 and 8).

**Not yet built:** invitation resend, password recovery, media uploads and albums.

**Open decisions:** quotation, booking verification and payment procedures, and package pricing.

## Product direction

**Approved.** These are decisions, not a list of what is built. [The database design](supabase/DATABASE_DESIGN.md#4-business-rules-and-constraints) shows which rules are already enforced.

- Vowed is one wedding experience: customisable invitations, a polished guest camera with filters, and an album the couple can manage and download.
- Packages differ by business features, storage allocation, guest upload period and gallery retention. Technical media settings are the same for every package.
- Basic packages support photos only. Higher packages can include short videos.
- Videos are limited to 30 seconds by the application. The server does not check duration in the MVP, but it does enforce file size.
- Photos have the same quality in every package. The browser converts them to JPEG before uploading.
- There is no fixed limit on photos, videos or guests. Guest capacity is guidance only. Uploads are subject to fair use and the event's storage allocation, which an Admin can increase.
- Guests can contribute from publishing until the upload period ends. Couples can switch uploads off. The couple keeps the album until retention ends.
- Guests give only a name of their choice, with no account or verification. Names may repeat, and fake or duplicate guests are accepted in the MVP.
- The couple browses the album guest by guest. Each guest sees only their own photos.
- Media, guest names, wishes and guest sessions are deleted once retention and a 7-day grace period have passed, also for cancelled events. Purchase and audit records stay.
- A booking must match the package on its request. Rebooking a cancelled event with the same payment counts as revenue once.
- Changing a package never changes an event that was already sold.
- Paid upgrades are allowed, including after publishing. An Admin applies one after confirming the payment. An upgrade can add storage, features or time, and never reduces what the couple has. Every upgrade is recorded and earlier purchases stay unchanged.
- The backend enforces package features, upload periods, file types, file sizes and storage.

Boomerang is a possible future feature for eligible packages.

## Functional requirements

These form the current MVP planning baseline. Commercial constraints such as limits and pricing remain subject to confirmation.

| ID    | Requirement                                                                                    | Status                                                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| FR-01 | Public website, product introduction, demo and enquiries                                       | Partly implemented: homepage and guest demo; WhatsApp enquiry awaits the business number                                      |
| FR-02 | Admin and Couple authentication and authorisation                                              | Implemented: sign-in, logout, role-based access, invitation activation (VOW-10). Recovery not yet built                       |
| FR-03 | Customer account creation and management                                                       | Implemented: backend (VOW-8) and Admin interface (VOW-9)                                                                      |
| FR-04 | Event creation, configuration and lifecycle management                                         | Partly built: database only. No screens                                                                                       |
| FR-05 | Approved themes, typography and event-level language                                           | MVP baseline                                                                                                                  |
| FR-06 | Event storage allocation and monitoring                                                        | Partly built: allocation in the database only. Usage, limits and monitoring not built                                         |
| FR-07 | Event invitation links and QR codes                                                            | Partly built: the link created at publishing opens the real invitation. No QR codes, and no screen to publish an event        |
| FR-08 | Event-scoped guest identity and access                                                         | Implemented: joining by name and restoring the guest in the same browser                                                      |
| FR-09 | Browser camera, gallery selection and photo filters                                            | Prototype implemented                                                                                                         |
| FR-10 | Photo and short video uploads, and guest personal album                                        | MVP baseline: prototype album is browser memory only                                                                          |
| FR-11 | Written guest wishes                                                                           | Partly built: guests send real wishes. The couple can read them through the API, but has no screen yet                        |
| FR-12 | Couple access to wedding photographs, videos and wishes                                        | MVP baseline                                                                                                                  |
| FR-13 | Wedding media downloads                                                                        | MVP baseline                                                                                                                  |
| FR-14 | Persistent backend storage replacing prototype data                                            | MVP baseline                                                                                                                  |
| FR-15 | Enforcement of ownership, event status, package features, storage, upload period and retention | Partly built: ownership, event status and package values in the database. Upload, storage and retention enforcement not built |

Guest names and wishes are saved for real events. Guest photos are lost on refresh and never leave the browser until FR-10 is delivered. The sample events linked from the homepage keep everything in the browser.

## Non-functional requirements

No numerical performance SLA, availability SLA or package retention period has been approved.

**Security**

- Enforce authorisation in the backend, and keep each event's data isolated from every other event's.
- Prevent privilege escalation, and protect customer and guest information.
- Keep privileged credentials out of Angular.
- Keep media storage private by default.
- Validate input and uploaded media.

**Usability**

- Mobile-first guest experience. Public, Admin and Couple interfaces are responsive.
- Text must stay readable outdoors. Forms and navigation must be accessible.
- Each event uses one consistent language.
- Loading, empty, error and upload states must be clear.

**Reliability**

- Handle partial provisioning failures, and network and upload failures, without creating inconsistent records.
- Give clear retry or reconciliation instructions.
- Establish backup and recovery procedures before production.

**Performance**

- Avoid unnecessary frontend dependencies and keep the bundle small.
- Paginate customer and media records.
- Optimise uploaded images where appropriate, with users on mobile data in mind.

**Maintainability**

- Simple, readable code with clear frontend and backend responsibilities.
- Version-controlled migrations and meaningful automated tests.
- Consistent naming and explicit business rules.

**Cost efficiency**

- Minimise infrastructure and paid services.
- Monitor storage and bandwidth.
- Enforce file sizes and each event's storage allocation. Describe unlimited uploads as subject to fair use.

## Client design direction

- **Reference:** https://detimora.com/ is structural inspiration for the public website and customer journey. Do not copy its branding, source code, photographs, pricing or complete feature set.
- **Tokens:** keep Vowed's existing design tokens in `src/styles.scss`. The public palette is Dark Olive `#303B2D`, Ivory `#F7F3E9`, Champagne Gold `#C7A66D`, Cream `#E9DFCC` and Charcoal `#222320`.
- **Public website:** luxury editorial wedding aesthetic.
- **Admin portal:** practical, task-focused business interface.
- **Couple portal:** refined, minimal and romantic.
- **Guest portal:** the existing floral, gold and cream design, with outdoor-readable alternatives.

Client feedback to carry forward:

- Support BM or English, with one consistent language per event.
- Consider suitable cursive fonts and decorative patterns.
- Improve outdoor readability.
- Keep the supported photo filters.
- Remove or defer voice messages.
- Short videos are approved for higher packages.
- Refine the guest layout and headings later.

Final UI/UX refinement is deferred until core functionality is established.

## MVP scope

The MVP establishes the complete workflow: Admin onboards a customer, the customer manages events, guests participate, and the customer retrieves wedding memories. The MVP baseline requirements above define it.

Do not build these without explicit scope approval:

- Public customer registration.
- Automated payment gateway, advanced invoicing or an advanced package editor.
- Voice messages, digital salam kaut or Boomerang.
- Live projector gallery.
- Advanced theme editor.
- Automated storage top-ups.
- Advanced analytics.
- Package downgrades, refunds and automated payments.
- Server-side video conversion or duration checks.

## Architectural decisions

**Implemented:**

- **Frontend:** an Angular single-page app with standalone components and SCSS design tokens. It uses no UI component library.
- **Backend:** Supabase. Auth handles identities, and PostgreSQL holds the data under grants and Row Level Security. Edge Functions run privileged operations. Storage is available for media.
- **Roles:** the database profile is the only source of the Admin or Couple role.
- **Privileged operations:** operations that need server credentials, such as creating accounts, run in Edge Functions after checking the caller's session and role. Admin reads and simple updates use database functions that check the caller's role, or row policies for reading, as with packages and events.
- **Schema changes:** versioned SQL migrations are the source of truth. Shared migrations are corrected with a new migration, never rewritten.
- **Environments:** each build target fixes its Supabase URL and publishable key at build time.

**Proposed deployment:**

- `duadara.com` hosts the main Dua Dara website. It is not part of Vowed.
- `vowed.duadara.com` hosts Vowed in production.
- `staging-vowed.duadara.com` is a possible staging environment.
- An earlier prototype is deployed at https://vowed-2q2.pages.dev.
- A hosted Supabase project, `vowed-staging`, exists, but its readiness has not been established.
- Domain configuration and hosted deployment are deferred.

## Outstanding business decisions

- Approved business WhatsApp number.
- Final package prices.
- Storage allocation for each package.
- Upload and retention periods for each package.
- Shared guest gallery visibility.
- Which packages include short videos. The sample data gives them to Signature and Ultimate.
- Storage top-up pricing.
- Invitation resend workflow.
- Production email configuration.
- Final theme designs and marketing content.
- Quotation, booking verification and payment procedures.

## Development roadmap

**Completed and merged:** guest-experience prototype, then

- VOW-3: local Supabase infrastructure.
- VOW-4: Angular and Supabase integration.
- VOW-5: database migration strategy.
- VOW-6: basic application layouts.
- VOW-7: authentication and application roles.
- VOW-8: customer management backend.
- VOW-9: customer management frontend.

**Merged, acceptance outstanding:** VOW-10, customer account activation and first-password setup. A browser check of activation passed locally. The manual acceptance checks have not been recorded as done.

**In progress:** the database foundation. See [Current state](#current-state).

**Later, to be sequenced in Kaneo:** package and event screens, themes and event language, invitation links and QR codes, guest identity, persistent uploads and wishes with private storage, couple access and downloads, limits and retention enforcement, hosted staging deployment with mobile verification.

**Agreed sequencing constraints:**

- Select the hosted email provider before staging. Compare cost, delivery reliability and support for Auth emails. Hosted invitations and password recovery depend on it.
- Deploy an initial HTTPS staging environment straight after camera and gallery integration. The browser camera needs a secure context, and guests use phones, so mobile testing cannot wait for final deployment.
- Complete invitation resend and password recovery before client acceptance testing.

**Production hardening before launch:**

- Invitation URL exposure: the activation token stays in the address bar and browser history until activation succeeds. Keep it out of logs and analytics.
- `secure_password_change`: currently off, so any session holder can change the password without signing in again. Review it together with password recovery.
- PKCE: consider moving the Auth client from the implicit flow to PKCE once invitations sent before VOW-10 are no longer in use.
- Partial activation failures: an account whose invitation was accepted but whose password was not saved has no way back in once its session ends. Invitation resend or password recovery must cover this case.
