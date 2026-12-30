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

Snapshot from 30 December 2026. Check it against `git status`, `git log` and `npx supabase migration list`, then update it when the work moves on.

**Branch:** `vowed-accounts`, local only, created from `vowed-packages-and-options`. It adds the first task of registration. Staging runs the website of commit `3c1f6f4`, with the [photo frame fix](ACCEPTANCE_CHECKLIST.md#defect-photo-frame), and the database of `333f155`. Both are on `staging`. Later commits on `vowed-accounts` are not released: Tasks 2 to 7 of the [registration plan](docs/superpowers/plans/2026-12-27-customer-accounts.md) and the fix for [lost logins](ACCEPTANCE_CHECKLIST.md#defect-logged-out). On 30 December 2026, 722 frontend tests and 196 database and function tests passed on this branch, all three builds, and in Edge the whole way from registering to an approved, paid booking with its event. `vowed-packages-and-options` adds [part 2](#packages-and-options), and was created from `vowed-booking-references`, which adds [booking references](#booking-references) and was created from `vowed-manual-booking`. Later commits on `vowed-booking-references` only update documents. Later commits on `vowed-manual-booking` only update documents. The release holds items 1 to 5 of [Stage 1](#development-roadmap), and the publishing switch, password rules and payment rule. **[Released to staging](DEPLOYMENT_READINESS.md#stage-1-release-on-staging-27-december-2026) on 27 December.** Nothing is merged into `dev` or `main`.

**The core Stage 1 workflow is accepted, on 27 December 2026,** from the project owner's manual test on staging:

- Creating a customer, the branded invitation email, activation and the Couple portal.
- Booking, manual payment confirmation, and the event it creates.
- Publishing, and opening the invitation with its QR code on a real iPhone.
- Guests joining without an account, camera and gallery photos, wishes, and the couple seeing them.
- Cancelling: the Couple portal shows Cancelled, and guests see that the event is not available.

<a id="booking-references"></a>**Part 1, booking references, is accepted on 27 December 2026,** on staging release `f6f78ff`. Every booking has a permanent reference, such as `VWD-2026-000123`. Couples see it on their bookings, Admins on bookings and events, and WhatsApp messages contain it. Admins search it at `/admin/bookings`. A booking reference is refused as a payment reference. The rules are in the [bookings section](supabase/README.md#bookings-and-events). On staging, with migrations `20261227110000` and `20261227120000`. The results are in [DEPLOYMENT_READINESS.md](DEPLOYMENT_READINESS.md#booking-references-release-27-december-2026). The project owner did the [manual steps R1 to R8](ACCEPTANCE_CHECKLIST.md#booking-references), and all passed.

On 27 December 2026, 472 frontend tests and 121 database and function tests passed, and all three builds. In Edge, the previous website and the new one both sent, approved and paid a booking against the migrated local database.

<a id="packages-and-options"></a>**Part 2, printed invitations and service options, is accepted by the project owner on 27 December 2026,** on staging release `6c3cf2e`. [P5 to P9](ACCEPTANCE_CHECKLIST.md#packages-and-service-options) were checked by automated tests only, not by hand on staging: changing an approved booking, approving it again, paying an older booking, and an upgrade with printed invitations. Packages include a number of printed invitations. Add-ons can be options of a service, and a booking has at most one option of each. When an Admin changes the package or add-ons of a booking, they must confirm that the customer knows before the next approval or payment. When the total changes, the approval also ends. Customers see the storage limit in the package comparison and in their booking. The rules are in the [packages](supabase/README.md#packages) and [bookings](supabase/README.md#bookings-and-events) sections. The Admin booking and event pages show in the history who told the customer, when, and what changed. Migrations `20261227130000` to `20261227160000` are applied on staging. On 27 December 2026, all 540 frontend tests and 144 database and function tests passed, all builds, and in Edge 46 checks of the new website and 7 of the previous website against the migrated database.

**Next steps of the new customer journey:** parts 1 and 2 of the [approved direction](docs/superpowers/specs/2026-12-27-customer-onboarding-design.md) are built. Parts 3 to 6 are not: registration, the new booking pages, booking emails, and Stage 2 readiness. Each needs its own approval. Registration has an [approved plan](docs/superpowers/plans/2026-12-27-customer-accounts.md). Its first task ends access together with the session and gives Admin access only after a login with the password. It is [released to staging](DEPLOYMENT_READINESS.md#ended-sessions-and-admin-access-release). The [manual steps](ACCEPTANCE_CHECKLIST.md#ended-sessions-and-admin-access) passed, and it is **accepted** on 30 December. The second task, the [customer profile after registration](supabase/README.md#registration), is built **locally only** with migration `20261230100000`. The third task, [codes by email](supabase/README.md#codes-by-email), is built too. The fourth and fifth add logins, registration and password recovery with a code, and [their pages](README.md#login-and-portal-access). The sixth adds the [security check](supabase/README.md#security-check-and-rate-limits), and the seventh the attack tests and two reviews. All are local only. The [release plan](DEPLOYMENT_READINESS.md#registration-and-codes-release-planned) waits for approval. Public sign-up is on in the local stack only. On 30 December 2026, 550 frontend tests and all eleven database suites passed. The open [photo frame checks](ACCEPTANCE_CHECKLIST.md#defect-photo-frame) do not block it, but are required before production. An authenticator app for Admins is required before production.

**Not verified by hand yet:** Android, refusing the payment of a cancelled event in the app, WhatsApp links on staging, add-ons, and the other steps in [still to verify](ACCEPTANCE_CHECKLIST.md#still-to-verify). They are required before production. The checkpoint is the tag `stage-1-core-accepted`, also on GitHub.

| Commit    | Contents                                                        |
| --------- | --------------------------------------------------------------- |
| `1674b49` | Renames `profiles` to `mst_profile`                             |
| `39774cd` | Packages, their change history, and development sample packages |
| `4a6e2c4` | Approved product direction and database design                  |
| `f204e2d` | Events migration, as a conditionally approved checkpoint        |
| `ecfc1fd` | The reviewed business rules for events, as a forward migration  |
| `7b26565` | Guests and wishes in the database                               |

The later commits link rebookings to cancelled events, connect the guest pages to the database, and add guest photos. The events rules, guest sessions and connected guest pages are **approved**. Guest photos work on staging. Android and the phone checks below are open.

**Photos per selection:** the gallery page takes up to 30 photos at a time, because it shows full-size previews and must stay usable on a phone. This is **not a limit per guest**: guests can send more batches, up to 300 files an hour as protection against abuse, while the event has storage left. Three batches (30, 30 and 15 of 75 chosen photos) passed in a local browser test. When a guest chooses more than 30, the page says how many were added and how many were not. That message is on staging since 27 December, and is still to be checked on a real phone.

**Customer accounts:** Admins can see the invitation status, resend invitations, and deactivate, reactivate or delete customers. The rules are in the [customer section](supabase/README.md#invitation-status). Creating and activating a customer is accepted. The other actions await review.

**Admin packages:** the package pages create, view, edit, activate and deactivate real packages. Tested manually and **approved**. On staging. It needed no migration.

**Admin bookings:** Admins record, approve, correct, decline and cancel bookings, and confirm the full payment, which creates the event. The rules are in the [bookings section](supabase/README.md#bookings-and-events). On staging.

**Add-ons and settings:** Admins manage add-ons at `/admin/addons` and the business WhatsApp number at `/admin/settings`. On staging.

**WhatsApp:** the homepage, its footer and the customer's bookings open a chat with the business number, and the Admin booking page opens a chat with the customer. The rules are in the [settings section](supabase/README.md#business-settings). It needed no migration. On staging.

**Homepage:** it shows the active packages and add-ons with their prices, and each package has its own WhatsApp link. It no longer mentions downloads or videos, and no package can include videos. The rules are in the [package section](supabase/README.md#packages). On staging.

**Admin portal start page:** Admins land on Bookings. The dashboard and storage monitoring only had sample data, so they have no route or link, and their old addresses lead to Bookings. The components stay in the repository. **Approved.** On staging.

**Publishing switch:** an Admin pauses or allows publishing for all events at **Settings**. The database enforces it and records each change. It starts paused in a new database. It is on locally, and stays off in production until Stage 2 is accepted. The rules are in the [settings section](supabase/README.md#business-settings). **Approved.** On staging.

**Passwords:** a new password needs at least 10 characters, with a letter and a number. Existing passwords keep working. **Approved.** On staging.

**Cancelled events:** a payment can never be used for a second booking. The [rules](#cancellations-and-refunds) are enforced in the database. On staging. Cancelling is accepted, and refusing the payment is still to be checked by hand.

**Payments:** customers pay Dua Dara directly, and an Admin confirms it. The [payments section](supabase/README.md#payments) has the workflow. The simulated FPX bank is removed.

**Customer bookings:** customers send a booking for approval at `/couple/bookings/new`, with a package, add-ons, phone number and total, and can withdraw an unpaid one. The [bookings section](supabase/README.md#bookings-and-events) has the rules. On staging.

**Admin events:** a list of paid events, and one page per event with its customer, purchases, storage and history. Admins correct details, move the date, extend, upgrade and cancel there. The rules are in the [bookings and events section](supabase/README.md#bookings-and-events). On staging, awaits review.

**Couple portal:** customers see their real events, complete the details, choose a theme from their package, preview, publish, share the link or QR code, and switch photos and wishes on or off. It needed no migration. The rules are in the [couple section](supabase/README.md#couples-set-up-and-publish-an-event). On staging, awaits review.

**Database:** all migrations up to `20261227170000` are applied on the hosted project `vowed-staging`. Staging has one package, and one test service and one test add-on. The local database has example packages and add-ons.

**Last test results**, on the local Supabase stack:

| Check, 25 and 27 December                                                           | Result            |
| ----------------------------------------------------------------------------------- | ----------------- |
| Bookings, add-ons and payments integration suite                                    | 22 of 22 passed   |
| Settings integration suite                                                          | 6 of 6 passed     |
| Packages integration suite                                                          | 9 of 9 passed     |
| Events integration suite                                                            | 20 of 20 passed   |
| Event management integration suite                                                  | 7 of 7 passed     |
| Guests integration suite                                                            | 12 of 12 passed   |
| Customers integration suite                                                         | 20 of 20 passed   |
| Media integration suite                                                             | 12 of 12 passed   |
| Profiles integration suite                                                          | 6 of 6 passed     |
| All Angular tests                                                                   | 449 of 449 passed |
| Production, staging and demo builds                                                 | Passed            |
| Booking to event, with add-ons, a price change and a wrong amount, in headless Edge | Passed            |
| Guest pages and couple albums in headless Edge                                      | Passed            |
| WhatsApp links on the homepage and bookings, with a failed save, in headless Edge   | Passed            |
| Homepage packages and add-ons, at four screen widths, in headless Edge              | Passed            |
| Admin start page, navigation and access by role, in headless Edge                   | Passed            |
| Pausing publishing for a couple, their guests and an Admin, in headless Edge        | Passed            |
| Password rules on the activation page, in headless Edge                             | Passed            |
| All migrations and the seed file on an empty database, then all database suites     | Passed            |
| Booking to event, with a refused payment of a cancelled event, in headless Edge     | Passed            |
| Upgrade and rollback of the staging version, with existing records                  | Passed            |
| Booking to event on hosted staging, 29 checks, undone afterwards                    | Passed            |
| 75 photos in three batches of up to 30, in headless Edge                            | Passed            |

**Next steps**

1. Save the WhatsApp number at **Settings** on staging, and create test add-ons.
2. Do the steps [still to verify](ACCEPTANCE_CHECKLIST.md#still-to-verify), starting with Android and the refused payment.
3. Check the message about photos that were left out on a real phone. Finish the phone checks below.
4. Build deleting media, retention and cleanup. The order and drafts are in the [migration sequence](supabase/DATABASE_DESIGN.md#migration-sequence). Ask before running `db reset`, because it erases local data.
5. Build [downloads](supabase/DATABASE_DESIGN.md#downloads) and videos as separate tasks.

**To test on a real iPhone (Safari) and Android phone (Chrome)**. A simulated camera cannot confirm these:

- Opening the camera, switching cameras, zoom, and saving a photo with each style. Compare the saved colours with the preview.
- HEIC photos from the iPhone gallery, and HEIC photos opened on Android.
- Portrait photos keep the right way up.
- Choosing 30 full-size photos at once. The gallery page shows full-size previews, so watch for slow pages or a page that reloads itself.
- Uploading on weak mobile data, losing the connection, locking the phone, and switching to another app during an upload.
- Opening invitations inside WhatsApp and Instagram, which use their own browsers.

**Outstanding before production launch**, recorded on 25 December 2026:

- [x] **Payment reuse for cancelled events.** Decided and built on 27 December: it is [not possible](#cancellations-and-refunds).
- [ ] **Review payment reference corrections.** An Admin can change the reference of a recorded payment, also of a cancelled event. The old reference can then be used for a new booking, which gets around the rule above. Today only the required reason and the history show it. Decide before production whether to refuse a reference that was ever recorded, refuse corrections on cancelled events, or accept the risk.
- [x] **Temporary publishing restriction.** Built and tested locally. A new database starts with publishing paused. Turn it on in production only after Stage 2 is accepted.
- [x] **WhatsApp integration** with the number from **Settings**: checked by hand and accepted. Enter the client's number before launch.
- [ ] **No sale of unavailable features.** Customers must not be able to buy a package that advertises something that does not work yet. Videos are paused in the database and downloads are not advertised. Purchased packages keep the download entitlement, which starts working in Stage 2. Tell customers who ask, because albums end with their retention period.
- [x] **Manual test of the core workflow** on staging, accepted on 27 December.
- [ ] **Remaining acceptance steps**, with Android and the refused payment of a cancelled event: [still to verify](ACCEPTANCE_CHECKLIST.md#still-to-verify).

**Known issues**

- **Accounts can still be discovered by calling Auth directly,** and an invitation link can be cancelled by asking for a code. [Limits of codes by email](supabase/README.md#codes-by-email). Before sign-up is enabled on a hosted project, repeat the tests with planted passwords there, directly and at the same time.
- **Logged out when switching between two windows: fixed locally, not released.** Staging still has the defect. [Causes and tests](ACCEPTANCE_CHECKLIST.md#defect-logged-out).
- **Expired media is hidden but not deleted yet.** Files of abandoned or rejected uploads also stay in Storage. The cleanup job must be live before the first paid event's retention ends.
- **Unsent photos are lost when the page is closed or reloaded.** The browser asks for confirmation first, although iPhones may not show it. Photos that were sent are safe.
- **The frame of a photo style was missing from saved photos.** The project owner decided on 27 December that it belongs in the photo. The fix is on staging since 28 December, and [F1 to F6](ACCEPTANCE_CHECKLIST.md#defect-photo-frame) on real phones are still open. Photos that were already taken stay without a frame.
- **There is no Admin overview or storage monitoring yet.** The sample pages are hidden. An Admin sees the storage allocation of one event on its page, not how much is used.
- **The Admin customer list scrolls sideways on phones,** by about 30 pixels.
- **Release `mst_profile` as one change.** The migration, the Angular app and the `create-customer` function must go out together, or sign-in fails.
- **Deploy the `guest-media` function with the media migration and the app.** Guest pages need all three.
- **Customer and media tests need the function server running.** Run `npx supabase functions serve` and wait until a `POST` to `create-customer` returns `401`. Starting it restarts the local gateway, which can fail tests that are already running.
- **The sample packages were loaded directly.** Loading them through a full `db reset` has not been tested.

- **Package promotions, badges and display order have no screen.** They can only be set in the database. The package pages keep them unchanged.
- **Two Admins editing the same package overwrite each other.** The last save wins, and the history keeps both versions.

**Not yet built:** password recovery, videos, downloads, deleting media and the cleanup job.

**Open decisions:** see [Outstanding business decisions](#outstanding-business-decisions).

## Product direction

**Approved.** These are decisions, not a list of what is built. [The database design](supabase/DATABASE_DESIGN.md#4-business-rules-and-constraints) shows which rules are already enforced.

- Vowed is one wedding experience: customisable invitations, a polished guest camera with filters, and an album the couple can manage and download.
- Packages differ by business features, storage allocation, guest upload period and gallery retention. Technical media settings are the same for every package.
- Basic packages support photos only. Higher packages can include short videos.
- Videos are limited to 30 seconds by the application. The server does not check duration in the MVP, but it does enforce file size.
- Photos have the same quality in every package. The browser converts them to JPEG before uploading.
- There is no fixed limit on photos, videos or guests. Guest capacity is guidance only. All photos of an event share its storage limit, which customers see before they book and an Admin can increase.
- Guests can contribute from publishing until the upload period ends. Couples can switch uploads off. The couple keeps the album until retention ends.
- Guests give only a name of their choice, with no account or verification. Names may repeat, and fake or duplicate guests are accepted in the MVP.
- The couple browses the album guest by guest. Each guest sees only their own photos.
- Media, guest names, wishes and guest sessions are deleted once retention and a 7-day grace period have passed, also for cancelled events. Purchase and audit records stay.
- A booking must match the package on its request. Every booking needs its own payment. See [cancellations and refunds](#cancellations-and-refunds).
- Changing a package never changes an event that was already sold.
- **Every package includes the QR code and album downloads.** The QR code is the main way to share an event. Each environment uses its own fixed address in it.
- **Add-ons** are optional services with a price and a maximum quantity. A booking keeps the prices that were agreed. An Admin checks availability by hand. A service with options, such as 50, 100 or 200 servings, allows one option in a booking.
- **Payment is always in full** and equals the booking total. Deposits, part payments and differences are deferred.
- Do not advertise a feature that is not built.
- Paid upgrades are allowed, including after publishing. An Admin applies one after confirming the payment. An upgrade can add storage, features or time, and never reduces what the couple has. Every upgrade is recorded and earlier purchases stay unchanged.
- The backend enforces package features, upload periods, file types, file sizes and storage.

Boomerang is a possible future feature for eligible packages.

### Cancellations and refunds

**Approved** on 27 December 2026 for the MVP.

- **Cancelling does not refund a payment automatically.** This does not mean that payments are non-refundable: the client's policy decides that, and texts for customers must not say otherwise.
- Vowed itself processes no refunds, partial refunds, deposits or top-ups. There is no refund module.
- A customer who wants to cancel or get a refund contacts Dua Dara on WhatsApp.
- Only an Admin cancels a paid event, with a reason, and it stays in the history.
- Cancelling never deletes or changes the payment record. Bookings, purchases and payments are kept.
- A payment cannot be used for another booking, whether the new total is the same or not. A new booking needs its own payment reference and the full approved total.
- **When only the date changes, move the date** instead of cancelling.
- Exceptions are arranged outside Vowed, following the client's policy.

Two consequences:

- A cancelled event still counts as revenue after a refund, because Vowed does not know about it. The client's own books are the authority on refunds.
- An Admin can correct a mistyped payment reference, also of a cancelled event. The old text is then free again. The history shows who did it and why.

### Customer registration and booking

**Partly built.** Customers book their own events. For the MVP, an Admin creates each account, and registering without an Admin comes in Stage 3.

- Later, customers register with email, then with Google.
- Customers manage their account and submit their own bookings.
- Admins can still create customers and bookings. Both routes end in the same kind of event.
- Payment comes after an Admin approves the booking. The customer pays Dua Dara directly, with instructions sent on WhatsApp, and an Admin confirms the full payment.
- Online payment is not planned for the MVP.

What the database already supports:

| Step                                                | Now                                                                                                                                |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| See packages on sale                                | `list_public_packages` returns active packages, also to visitors                                                                   |
| Customer submits a booking                          | `submit_booking_request` accepts one from a signed-in couple. The database keeps the price and contents of the package and add-ons |
| Admin approves it, or records one                   | `approve_booking_request` lets the customer pay. A booking that an Admin records is approved at once                               |
| Admin confirms a payment                            | `confirm_booking_payment` creates one event and one purchase, only for the full total                                              |
| Package changes or becomes inactive after a request | The request stays valid with the agreed price and contents. There is no expiry until one is approved                               |
| Package changes after a sale                        | The event and its purchase record keep the values they were booked with                                                            |
| Customer registers without an invitation            | **Missing.** Sign-up is off, and only an Admin's invitation creates the `COUPLE` profile                                           |

## Functional requirements

These form the current MVP planning baseline. Commercial constraints such as limits and pricing remain subject to confirmation.

| ID    | Requirement                                                                                    | Status                                                                                                                                             |
| ----- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-01 | Public website, product introduction, demo and enquiries                                       | Partly implemented: homepage with real packages, guest demo and WhatsApp enquiry; the client's number and prices are open                          |
| FR-02 | Admin and Couple authentication and authorisation                                              | Implemented: sign-in, logout, role-based access, invitation activation (VOW-10). Recovery not yet built                                            |
| FR-03 | Customer account creation and management                                                       | Implemented: backend (VOW-8), Admin interface (VOW-9), invitation status, resending, deactivation and deletion                                     |
| FR-04 | Event creation, configuration and lifecycle management                                         | Implemented: booking, payment, Admin management, and setup and publishing by the couple                                                            |
| FR-05 | Approved themes, typography and event-level language                                           | Partly built: couples choose a theme from their package, wording, decoration and language. No typography choice                                    |
| FR-06 | Event storage allocation and monitoring                                                        | Partly built: allocation, and the limit on photo uploads. An Admin sees and raises the allocation on the event page. No usage report or monitoring |
| FR-07 | Event invitation links and QR codes                                                            | Implemented: the link, copying and sharing it, and a QR code to print, in every package. The code still uses the address of the page it is made on |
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
- Enforce file sizes and each event's storage allocation. Tell customers the storage limit, and never describe uploads as unlimited.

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

Customers book with an account that an Admin creates. Registering without an Admin is approved for Stage 3 of the [roadmap](#development-roadmap).

Do not build these without explicit scope approval:

- A real payment gateway, advanced invoicing or an advanced package editor.
- Voice messages, digital salam kaut or Boomerang.
- Live projector gallery.
- Advanced theme editor.
- Automated storage top-ups.
- Advanced analytics.
- Package downgrades, refunds, deposits and partial payments.
- Add-on stock, scheduling or suppliers.
- Server-side video conversion or duration checks.

## Architectural decisions

**Implemented:**

- **Frontend:** an Angular single-page app with standalone components and SCSS design tokens. It uses no UI component library.
- **Media storage:** Supabase Storage for the MVP, shared by all events, with a limit per event that the backend enforces. Cloudflare R2 is a [possible option after launch](supabase/DATABASE_DESIGN.md#storage-ceiling).
- **Backend:** Supabase. Auth handles identities, and PostgreSQL holds the data under grants and Row Level Security. Edge Functions run privileged operations. Storage is available for media.
- **Roles:** the database profile is the only source of the Admin or Couple role.
- **Privileged operations:** operations that need server credentials, such as creating accounts, run in Edge Functions after checking the caller's session and role. Admin reads and simple updates use database functions that check the caller's role, or row policies for reading, as with packages and events.
- **Schema changes:** versioned SQL migrations are the source of truth. Shared migrations are corrected with a new migration, never rewritten.
- **Environments:** each build target fixes its Supabase URL and publishable key at build time.

**Proposed deployment:**

- `duadara.com` hosts the main Dua Dara website. It is not part of Vowed.
- `vowed.duadara.com` is the intended production address, and `vowed-staging.pages.dev` is staging. Both await final confirmation. The first one currently serves the demo build of `dev`, also at https://vowed-2q2.pages.dev.
- The hosted Supabase project `vowed-staging` has the database and functions.
- Steps, settings and open points are in [DEPLOYMENT_READINESS.md](DEPLOYMENT_READINESS.md).

## Outstanding business decisions

- The client's business WhatsApp number. An Admin enters it at **Settings**. Until then a temporary number is used, which is never stored in the repository.
- Final package and add-on prices, and the maximum quantity of each add-on. The current ones are examples.
- The production domain, email service and sender address, and who approves the privacy notice.
- The client's refund policy: who gets money back, how much, and how it is recorded outside Vowed. The [rules in Vowed](#cancellations-and-refunds) are decided.
- When the first couple wants to send invitations or print QR codes. This is the deadline for Stage 2.
- Storage limit and number of printed invitations for each package.
- The services and their options, the price of an extra printed card, and its maximum quantity.
- Upload and retention periods for each package.
- Shared guest gallery visibility.
- Which packages include short videos once they are built. None can until then.
- Storage top-up pricing.
- Production email configuration.
- Final theme designs and marketing content.
- Whether a payment may be confirmed when guest uploads for the wedding date have already ended. The page warns, and the database accepts it.
- Whether an unpaid booking expires. Nothing expires until a period is approved.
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

**Merged, core accepted:** VOW-10, customer account activation and first-password setup. Activation passed by hand on staging on 27 December. Weak passwords and used links are [still to verify](ACCEPTANCE_CHECKLIST.md#still-to-verify).

**In progress:** the Admin portal. See [Current state](#current-state).

**Approved roadmap, 25 December 2026.** Three stages, each released when it is ready.

**Stage 1: accept real bookings**

1. Remove the FPX flow. Add booking totals, contact phone and manual payment confirmation. Built.
2. Add-ons: Admin pages, choosing them in a booking, and agreed prices. Built.
3. WhatsApp links on the homepage and on bookings. **Accepted** on 25 December 2026 after a manual check of the links.
4. Real packages and add-ons on the homepage. Remove claims about videos and downloads, and stop offering videos in packages. Built. A later forward migration allows videos again when they work. Purchased entitlements never change.
5. Hide the sample dashboard and storage pages. Admins land on Bookings. Built.
6. Production: its own Supabase project and website, domain, account emails, stronger password rules, and publishing switched off. The publishing switch and password rules are built. The rest starts after the [remaining steps](ACCEPTANCE_CHECKLIST.md#still-to-verify) pass on staging, and needs separate approval.

Done when a customer that an Admin created books with add-ons in production, an Admin confirms the payment, and the draft event appears.

**Enhancement, separate from the stages:** packages with printed invitations, and services with options. [Accepted, on staging](#packages-and-options).

**Stage 2: host real weddings.** Its deadline is the day the first couple wants to send invitations or print QR codes.

- Guest pages redesigned around the couple's own photo.
- A QR code with a fixed address per environment, also shared as an image.
- Downloads of one photo, one guest's album, and the whole event in parts.
- Storage used per event, with a warning at 80%.
- Password recovery.
- Tests on a real iPhone and Android phone, with a printed QR code.
- Then, once Stage 2 is accepted, an Admin switches publishing on in production.

**Stage 3: after launch**

- Media cleanup. **It must be live before the first event's retention ends.**
- Registration with email, then Google.
- A real dashboard, add-ons after payment, delivery tracking, videos and more themes.

Advanced analytics and promotions are deferred. **Media retention and cleanup must be live before the first paid event reaches its retention deadline.**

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
