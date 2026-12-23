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

Snapshot from 23 December 2026. Check it against `git status`, `git log` and `npx supabase migration list`, then update it when the work moves on.

**Branch:** `staging`. It includes the customer account changes from `vowed-customer-management`, which are deployed to staging but not merged into `dev`.

| Commit    | Contents                                                        |
| --------- | --------------------------------------------------------------- |
| `1674b49` | Renames `profiles` to `mst_profile`                             |
| `39774cd` | Packages, their change history, and development sample packages |
| `4a6e2c4` | Approved product direction and database design                  |
| `f204e2d` | Events migration, as a conditionally approved checkpoint        |
| `ecfc1fd` | The reviewed business rules for events, as a forward migration  |
| `7b26565` | Guests and wishes in the database                               |

The later commits link rebookings to cancelled events, connect the guest pages to the database, and add guest photos. The events rules, guest sessions and connected guest pages are **approved**. Guest photos await review.

**Customer accounts:** Admins can see the invitation status, resend invitations, and deactivate, reactivate or delete customers. The rules are in the [customer section](supabase/README.md#invitation-status). This awaits review.

**Admin packages:** the package pages create, view, edit, activate and deactivate real packages. Tested manually and **approved**. On staging. It needed no migration.

**Admin bookings:** Admins record, approve, correct, decline and cancel bookings, and confirm payments. The rules are in the [bookings section](supabase/README.md#bookings-and-events). On staging, awaits review.

**Simulated FPX payments:** customers can pay an approved booking with a test bank, for development and staging. The rules and the switch are in the [online payments section](supabase/README.md#online-payments). On staging, awaits review.

**Customer bookings:** customers send a booking for approval at `/couple/bookings/new`, and can withdraw an unpaid one. The [bookings section](supabase/README.md#bookings-and-events) has the rules. On staging, awaits review.

**Admin events:** a list of paid events, and one page per event with its customer, purchases, storage and history. Admins correct details, move the date, extend, upgrade and cancel there. The rules are in the [bookings and events section](supabase/README.md#bookings-and-events). On staging, awaits review.

**Couple portal:** customers see their real events, complete the details, choose a theme from their package, preview, publish, share the link or QR code, and switch photos and wishes on or off. It needed no migration. The rules are in the [couple section](supabase/README.md#couples-set-up-and-publish-an-event). On staging, awaits review.

**Database:** all thirteen migrations are applied locally and on the hosted project `vowed-staging`. Staging has no packages yet. The local database has three sample packages and one inactive test package. The test bank is switched on in both.

**Last test results**, on the local Supabase stack:

| Check                                                                                        | Result                        |
| -------------------------------------------------------------------------------------------- | ----------------------------- |
| Customers, events, guests, media and profiles integration suites, with the customer changes  | 68 of 68 passed               |
| Packages integration suite, 22 December                                                      | 9 of 9 passed                 |
| Booking requests integration suite, 22 December                                              | 13 of 13 passed               |
| Simulated payments integration suite, 22 December                                            | 17 of 17 passed               |
| Customers integration suite, 22 December                                                     | 20 of 20 passed               |
| Events integration suite, 22 December                                                        | 19 of 19 passed               |
| Event management integration suite, 22 December                                              | 7 of 7 passed                 |
| All Angular tests, 22 December                                                               | 366 of 366 passed             |
| Admin bookings in headless Edge on local Supabase, 22 December                               | Passed                        |
| Customer sends, withdraws and pays a booking in headless Edge on local Supabase, 22 December | Passed                        |
| Approval and simulated payments in headless Edge on local Supabase, 22 December              | Passed                        |
| Admin event management in headless Edge on local Supabase, 22 December                       | Passed                        |
| Couple portal, routes, demo and guest Angular tests, 23 December                             | 196 of 196 passed             |
| Events integration suite, 23 December                                                        | 20 of 20 passed               |
| Whole journey from booking to guest album in headless Edge on local Supabase, 23 December    | Passed                        |
| Guest pages and couple albums in headless Edge, 23 December                                  | 17 passed, 1 optional skipped |
| Customer management in headless Edge                                                         | 8 of 8 passed                 |
| Guest pages and couple albums in headless Edge, with a simulated camera                      | 16 of 16 scenarios passed     |
| All twelve migrations replayed on an empty database, 22 December                             | Only line endings differ      |
| Browser check of sign-in, customer creation and activation, before the packages migration    | 11 of 11 passed               |

**Next steps**

1. Follow the [approved development sequence](#development-roadmap).
2. Do the [manual staging test](DEPLOYMENT_READINESS.md#manual-test) on real phones, and check the open Auth settings in the same file.
3. Review the photo module, then test it on real phones with the list below.
4. Build deleting media, retention and cleanup. The order and drafts are in the [migration sequence](supabase/DATABASE_DESIGN.md#migration-sequence). Ask before running `db reset`, because it erases local data.
5. Build [downloads](supabase/DATABASE_DESIGN.md#downloads) and videos as separate tasks.

**To test on a real iPhone (Safari) and Android phone (Chrome)**. A simulated camera cannot confirm these:

- Opening the camera, switching cameras, zoom, and saving a photo with each style. Compare the saved colours with the preview.
- HEIC photos from the iPhone gallery, and HEIC photos opened on Android.
- Portrait photos keep the right way up.
- Choosing 30 full-size photos at once. The gallery page shows full-size previews, so watch for slow pages or a page that reloads itself.
- Uploading on weak mobile data, losing the connection, locking the phone, and switching to another app during an upload.
- Opening invitations inside WhatsApp and Instagram, which use their own browsers.

**Known issues**

- **Expired media is hidden but not deleted yet.** Files of abandoned or rejected uploads also stay in Storage. The cleanup job must be live before the first paid event's retention ends.
- **Unsent photos are lost when the page is closed or reloaded.** The browser asks for confirmation first, although iPhones may not show it. Photos that were sent are safe.
- **The decorative frame of a photo style is not saved,** only its colours. Decide whether guests expect the frame in the photo.
- **The Admin dashboard and storage pages still show sample data.** Every other page uses real records.
- **Release `mst_profile` as one change.** The migration, the Angular app and the `create-customer` function must go out together, or sign-in fails.
- **Deploy the `guest-media` function with the media migration and the app.** Guest pages need all three.
- **Customer and media tests need the function server running.** Run `npx supabase functions serve` and wait until a `POST` to `create-customer` returns `401`. Starting it restarts the local gateway, which can fail tests that are already running.
- **The sample packages were loaded directly.** Loading them through a full `db reset` has not been tested.

- **Package promotions, badges and display order have no screen.** They can only be set in the database. The package pages keep them unchanged.
- **Two Admins editing the same package overwrite each other.** The last save wins, and the history keeps both versions.

**Not yet built:** password recovery, videos, downloads, deleting media and the cleanup job.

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

### Customer registration and booking

**Approved, not built.** Customers will be able to register themselves and book their own events. The Admin portal comes first.

- Customers register with Google or with email.
- Customers manage their account and submit their own bookings.
- Admins can still create customers and bookings. Both routes end in the same kind of event.
- Payment comes after an Admin approves the booking. An Admin confirms a payment manually, or the customer pays online.
- The payment gateway is **not chosen**. Until then, online payment is a simulated FPX bank for development and staging. It never runs in production.

What the database already supports:

| Step                                                | Now                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| See packages on sale                                | `list_public_packages` returns active packages, also to visitors                                                               |
| Customer submits a booking                          | `trn_booking_request` accepts one from a signed-in couple, and the database keeps the price and contents of the chosen package |
| Admin approves it, or records one                   | `approve_booking_request` lets the customer pay. A booking that an Admin records is approved at once                           |
| Customer pays, or an Admin confirms a payment       | Both use the same database function, which creates one event and one purchase                                                  |
| Package changes or becomes inactive after a request | The request stays valid with the agreed price and contents. There is no expiry until one is approved                           |
| Package changes after a sale                        | The event and its purchase record keep the values they were booked with                                                        |
| Customer registers without an invitation            | **Missing.** Sign-up is off, and only an Admin's invitation creates the `COUPLE` profile                                       |

## Functional requirements

These form the current MVP planning baseline. Commercial constraints such as limits and pricing remain subject to confirmation.

| ID    | Requirement                                                                                    | Status                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-01 | Public website, product introduction, demo and enquiries                                       | Partly implemented: homepage and guest demo; WhatsApp enquiry awaits the business number                                                           |
| FR-02 | Admin and Couple authentication and authorisation                                              | Implemented: sign-in, logout, role-based access, invitation activation (VOW-10). Recovery not yet built                                            |
| FR-03 | Customer account creation and management                                                       | Implemented: backend (VOW-8), Admin interface (VOW-9), invitation status, resending, deactivation and deletion                                     |
| FR-04 | Event creation, configuration and lifecycle management                                         | Implemented: booking, payment, Admin management, and setup and publishing by the couple                                                            |
| FR-05 | Approved themes, typography and event-level language                                           | Partly built: couples choose a theme from their package, wording, decoration and language. No typography choice                                    |
| FR-06 | Event storage allocation and monitoring                                                        | Partly built: allocation, and the limit on photo uploads. An Admin sees and raises the allocation on the event page. No usage report or monitoring |
| FR-07 | Event invitation links and QR codes                                                            | Implemented: the link, copying and sharing it, and a QR code to print when the package has one                                                     |
| FR-08 | Event-scoped guest identity and access                                                         | Implemented: joining by name and restoring the guest in the same browser                                                                           |
| FR-09 | Browser camera, gallery selection and photo filters                                            | Implemented. Not yet tested on real phones                                                                                                         |
| FR-10 | Photo and short video uploads, and guest personal album                                        | Partly built: photos and the personal album. No videos                                                                                             |
| FR-11 | Written guest wishes                                                                           | Implemented: guests send wishes, and the couple reads them                                                                                         |
| FR-12 | Couple access to wedding photographs, videos and wishes                                        | Partly built: photo albums by guest, and wishes. No videos                                                                                         |
| FR-13 | Wedding media downloads                                                                        | MVP baseline                                                                                                                                       |
| FR-14 | Persistent backend storage replacing prototype data                                            | Partly built: guest names, wishes and photos                                                                                                       |
| FR-15 | Enforcement of ownership, event status, package features, storage, upload period and retention | Partly built: everything except deleting media after retention, for photos                                                                         |

Guest names, wishes and photos are saved for real events. The sample events linked from the homepage keep everything in the browser.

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

Customer registration and self-service booking are approved, but wait for their place in the [development sequence](#development-roadmap).

Do not build these without explicit scope approval:

- A real payment gateway, advanced invoicing or an advanced package editor.
- Voice messages, digital salam kaut or Boomerang.
- Live projector gallery.
- Advanced theme editor.
- Automated storage top-ups.
- Advanced analytics.
- Package downgrades, refunds and partial payments.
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
- `vowed.duadara.com` is the requested staging address. It currently serves the demo build of `dev`, also at https://vowed-2q2.pages.dev.
- The hosted Supabase project `vowed-staging` has the database and functions. The website is not connected to it yet.
- Steps, settings and open points are in [DEPLOYMENT_READINESS.md](DEPLOYMENT_READINESS.md).

## Outstanding business decisions

- Approved business WhatsApp number.
- Final package prices.
- Storage allocation for each package.
- Upload and retention periods for each package.
- Shared guest gallery visibility.
- Which packages include short videos. The sample data gives them to Signature and Ultimate.
- Storage top-up pricing.
- Production email configuration.
- Final theme designs and marketing content.
- Quotation, booking verification and payment procedures.
- Whether a payment may be confirmed when guest uploads for the wedding date have already ended. The page warns, and the database accepts it.
- Whether an unpaid booking expires. Nothing expires until a period is approved.
- How to correct a confirmed payment, and refunds.
- Which payment gateway to use.
- Whether an account created by an Admin and a Google sign-in with the same email become one account.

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

**In progress:** the Admin portal. See [Current state](#current-state).

**Approved development sequence:**

1. Admin package management. Done.
2. Admin booking management, with approval and simulated FPX payments. Built, awaiting review.
3. Admin event management: one event page, and wedding detail corrections without cancelling. Built, awaiting review.
4. Couple event setup and invitation publishing. Built, awaiting review.
5. Storage monitoring.
6. Simple Admin dashboard.
7. Password recovery.
8. Customer registration with Google and email, and self-service booking management.

The Settings page is hidden. Advanced analytics and promotions are deferred. **Media retention and cleanup must be live before the first paid event reaches its retention deadline.**

**Later, to be sequenced in Kaneo:** themes and event language, invitation links and QR codes, guest identity, persistent uploads and wishes with private storage, couple access and downloads, limits and retention enforcement, hosted staging deployment with mobile verification.

**Agreed sequencing constraints:**

- Select the hosted email provider before staging. Compare cost, delivery reliability and support for Auth emails. Hosted invitations and password recovery depend on it.
- Deploy an initial HTTPS staging environment straight after camera and gallery integration. The browser camera needs a secure context, and guests use phones, so mobile testing cannot wait for final deployment.
- Complete password recovery before client acceptance testing.

**Production hardening before launch:**

- Invitation URL exposure: the activation token stays in the address bar and browser history until activation succeeds. Keep it out of logs and analytics.
- `secure_password_change`: currently off, so any session holder can change the password without signing in again. Review it together with password recovery.
- PKCE: consider moving the Auth client from the implicit flow to PKCE once invitations sent before VOW-10 are no longer in use.
- Partial activation failures: a customer who used the link without saving a password needs a new invitation from an Admin.
