# Physical Invitation Packages and Configurable Service Options Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins can sell packages with printed invitations and services with priced options, customers see what they get including the storage limit, and a changed total always needs a new approval.

**Architecture:** Three migrations extend the current tables and functions: printed invitations, add-on groups, and changed totals. Each service option is an ordinary add-on inside a group, so totals, corrections and agreed prices keep working. The Angular services map the new fields, and the existing Admin, booking and couple pages show them.

**Tech Stack:** PostgreSQL 17 (Supabase), Angular 22 with signals, Vitest, Node test runner. No new dependency.

**Spec:** [Customer onboarding design](../specs/2026-12-27-customer-onboarding-design.md), sections 5 to 8, 11 and 12.

**Status: approved on 27 December 2026,** with the addition below.

## Global Constraints

- No package or service name, price, quantity or period in code or migrations. Admins enter them. The demo build uses values marked as samples.
- Upgrading from 20 to 50 printed invitations gives 50, not 70. An Admin handles cards already delivered.
- A missing printed quantity in an older booking or event means 0. Agreed names, prices and quantities never change.
- "A changed total invalidates the previous booking approval. Payment confirmation is blocked until the booking is approved again. The Admin must inform the customer of the revised amount before reapproval."
- The storage limit is shown as "5 GB of photo storage", never replaced by "fair use", and never a selling point on the homepage cards.
- Payment stays manual and in full. No gateway, deposit, refund, stock or schedule. Guests stay anonymous.
- Only add to API contracts: the website now on staging must keep working with the new database.
- Never edit an existing migration. New files must sort after `20261227120000`. Run `npx supabase migration new <name> </dev/null` and check the name, because it uses UTC time.
- Do not run `supabase db reset`. Back up the local database before the first migration.
- Work on a new branch `vowed-packages-and-options`, created from `vowed-booking-references`. Do not push, merge or deploy. Do not touch `dev`, `main`, production or the tag `stage-1-core-accepted`.
- Commit messages end with the attribution line of the session.
- Nothing from parts 3 to 6: no registration, `/book` journey, emails, or storage usage.

## Added with the approval

"Ensure changes to selected services are communicated to the customer, including replacements that do not change the total."

- A second column, `trn_booking_request.customer_update_needed boolean not null default false`, is set by every correction of the package or add-ons, before and after an approval. `booking_version` leaves it out too.
- While it is set, the next approval **or** payment needs `customer_informed := true`, otherwise `PT409` with detail `CUSTOMER_NOT_INFORMED`. This replaces `TOTAL_CHANGE_NOT_CONFIRMED` in the tasks below, so one rule covers totals and services. `confirm_booking_payment` gets the same last parameter, `customer_informed boolean default false`.
- Confirming clears it and is recorded with the Admin. A same-total replacement keeps the approval.
- `list_own_bookings` and `vw_booking_request` return it. The customer sees a notice, and the WhatsApp message to the customer lists the package and add-ons as they are now.
- Existing bookings start with `false`, so they stay payable. The function `end_changed_approval` below is called `mark_booking_changed`, because it now does both.
- On the old website, a corrected booking cannot be approved or paid until the new website is live. Publish the website directly after the migrations.

## Decisions made while planning

These add detail to the design. All are approved.

| Decision                                                                                                         | Reason                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The last approved total is a column, `trn_booking_request.approved_total_sen`, that `booking_version` leaves out | Payment and pages need it. Reading it from the history would make a log part of the business rules. Leaving it out keeps approvals from changing the version |
| Every new approval after a changed total needs the confirmation, also when the total is back at the old amount   | The customer may have heard the amount in between. One rule is easier to follow                                                                              |
| An option inside a group has a maximum quantity of 1                                                             | A group means "pick one". "200 servings" is an option, not a quantity                                                                                        |
| A changed group is recorded in `aud_activity_log.details`, without a new column                                  | Groups cannot be deleted, so no key is needed to protect them                                                                                                |
| The homepage gets a "Compare packages" table below the cards, closed at first                                    | It is the detailed comparison that shows the limit. The cards stay about the wedding                                                                         |
| Bookings that are approved at the release keep their approval, with their current total as the approved one      | They were approved under the old rule                                                                                                                        |

## Review Focus

1. **The total changes again while the Admin confirms.** The confirmation must not cover an amount the Admin has not seen: `REQUEST_CHANGED` (Task 3).
2. **An add-on is moved into a group after someone booked it.** The booking keeps its line, can still be corrected, and the name is not written twice, such as "Booth: Booth: 50 servings" (Tasks 2 and 5).
3. **Changing from one option to another** in one step works, although both belong to the same group (Task 2).
4. **An agreed option that is no longer on sale** stays selected and visible when an Admin corrects other add-ons (Task 5).
5. **A confirmation tick from before** must not stay ticked after another correction (Task 6).

## Files

| File                                                                                                                                                                                     | Change                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `supabase/migrations/<timestamp>_printed_invitations.sql`, `_addon_groups.sql`, `_changed_totals.sql`                                                                                    | New                                       |
| `supabase/tests/packages`, `events`, `event-management`, `bookings` (`.integration.test.mjs`), `event-fixtures.mjs`                                                                      | New subtests, group fixtures and clean-up |
| `src/app/features/packages/package.service.ts`, `package-validation.ts`, `package-edit.component.ts`, `package-directory.component.ts`                                                   | Printed invitations                       |
| `src/app/features/addons/addon.service.ts`, `addon-validation.ts`, `addon-choice.component.ts`, `addon-edit.component.ts`, `addon-directory.component.ts`, `addon-feedback.ts`           | Groups and options                        |
| `src/app/features/addons/addon-group-edit.component.ts`, `src/app/features/portal/portal.routes.ts`                                                                                      | New page and its routes                   |
| `src/app/features/bookings/booking.service.ts`, `booking-request.component.ts`, `booking-feedback.ts`, `booking-whatsapp.ts`, `package-choice.component.ts`, `booking-form.component.ts` | Options, included items, changed totals   |
| `src/app/features/events/event.service.ts`, `event-detail.component.ts`, `event-history.component.ts`, `event-feedback.ts`                                                               | Printed invitations and history           |
| `src/app/features/payments/own-booking.service.ts`, `own-bookings.component.ts`                                                                                                          | Included items, changed total             |
| `src/app/features/public/public-offers.component.*`, `public-text.ts`                                                                                                                    | Cards, comparison, services               |
| `src/app/features/couple/couple-event.service.ts`, `couple-package.component.ts`                                                                                                         | Printed invitations                       |
| `src/app/core/demo/demo-{package,addon,booking,own-booking,event}.service.ts`                                                                                                            | The same contracts                        |
| `supabase/README.md`, `supabase/DATABASE_DESIGN.md`, `PROJECT_CONTEXT.md`, `DEPLOYMENT_READINESS.md`, `ACCEPTANCE_CHECKLIST.md`                                                          | Documentation                             |

---

### Task 1: Printed invitations in the database

**Files:** create `<timestamp>_printed_invitations.sql`. Test in `packages`, `events` and `event-management`. Update `supabase/README.md`.

**Interfaces:**

- Produces: `cfg_package.printed_invitations` and `mst_event.printed_invitations`, both `integer not null default 0 check (>= 0)`. `list_public_packages()` adds `printed_invitations integer, storage_gb integer` as its last columns. `vw_event` (so `get_event` and `list_events`) and `event_entitlements` add `printed_invitations`.

- [ ] **Step 1: Back up the local database** outside the repository, as `2026-12-27-before-packages-and-options.dump`, with `pg_dump -Fc` in the `supabase_db_vowed` container. Expected: `pg_restore --list` reads the file.
- [ ] **Step 2: Write the failing tests**
  - `packages`: replace "visitors and couples see public fields without storage" with "visitors and couples see the storage limit and printed invitations":

    ```js
    assert.equal(listed.storage_gb, photoPackage.storage_allocation_gb);
    assert.equal(listed.printed_invitations, 20);
    assert.ok(!('storage_allocation_gb' in listed) && !('status' in listed));
    ```

  - `packages`: `-1` returns `23514`. A package without the value gets 0. An Admin can change it, and the history records it.
  - `events`, "an event keeps the printed invitations that were agreed": book a package with 20, change the package to 30, pay. The event and the entitlements of its purchase say 20.
  - `events`, "a booking from before printed invitations can be paid": remove the key with `package_snapshot - 'printed_invitations'` through `queryLocalDatabase`, read the version again, then pay. The event says 0.
  - `events`, "an upgrade gives the higher number of printed invitations": 20 to 50 gives 50. Going to a package that differs only by having fewer cards returns `NOTHING_TO_UPGRADE`. A package that differs only by having more cards is a valid upgrade.
  - `event-management`: `get_event` returns the number, and the history of an upgrade contains `{ field: 'printed_invitations', before: 20, after: 50 }`.

- [ ] **Step 3: Run them.** `node --test supabase/tests/packages.integration.test.mjs supabase/tests/events.integration.test.mjs supabase/tests/event-management.integration.test.mjs`. Expected: the new subtests fail because the column does not exist.
- [ ] **Step 4: Write the migration.** Start each function from its newest definition.
  - `cfg_package` has grants per column. Grant insert and update of the new one to `authenticated`.
  - `confirm_booking_payment` inserts `coalesce(package.printed_invitations, 0)`. Without `coalesce`, older bookings cannot be paid.
  - `upgrade_event` uses `greatest(...)` and includes the number in its `NOTHING_TO_UPGRADE` condition.
  - `list_event_history` allows the field `printed_invitations`.
  - `list_public_packages` gets new result columns, so drop and create it, then repeat its `revoke` and its grants to `anon` and `authenticated`. Append the column to `vw_event` as the last one.

- [ ] **Step 5: Apply with `npx supabase migration up`** and run step 3 again. Expected: PASS.
- [ ] **Step 6: Update the contracts** in `supabase/README.md` and commit: `feat(packages): include printed invitations`

### Task 2: Service options in the database

**Files:** create `<timestamp>_addon_groups.sql`. Test in `bookings`. Modify `event-fixtures.mjs` and `supabase/README.md`.

**Interfaces:**

- Produces:
  - `cfg_addon_group (id uuid, name text unique, description text, display_order integer default 0, created_at)`, with the same length checks as `cfg_addon`.
  - `cfg_addon.group_id` (optional) and `cfg_addon.display_order integer not null default 0`.
  - `trn_booking_addon.group_id`, unique together with `booking_request_id`.
  - `list_public_addons()` adds `group_id uuid, group_name text, group_description text`, in display order.
  - `booking_addons` lines add `group_id`.
  - Error `PT409` with detail `ADDON_OPTION_CONFLICT`.
  - Fixture `createAddonGroup(label, changes)`, which returns the row.

- [ ] **Step 1: Write the failing tests** in `bookings`
  - "a customer picks one option of a service": two options sent together return `ADDON_OPTION_CONFLICT` and save no booking. One option is saved as `Booth <runId>: 50 servings <runId>` with its price.
  - "an Admin can swap one option for another": the correction from "50 servings" to "200 servings" succeeds in one call.
  - "grouping an add-on later does not change bookings": book two loose add-ons, then move both into one group. The lines keep their names. Changing a third add-on still works.
  - "options have a name per service and a quantity of 1": two groups can both have "Standard". A repeated name in one group, or among loose add-ons, returns `23505`. An option with a maximum of 2 returns `23514`.
  - "options are listed in display order": 50, 100 and 200 servings with orders 1, 2 and 3 come back in that order, below their group.
  - "only Admins manage groups": a couple reads no rows and gets `42501` on insert. Nobody can delete. Creating and changing a group is recorded with the Admin.

- [ ] **Step 2: Run** `node --test supabase/tests/bookings.integration.test.mjs`. Expected: the new subtests fail because the table does not exist.
- [ ] **Step 3: Write the migration**
  - Replace `cfg_addon_name_key` with `cfg_addon_name_per_group_key unique nulls not distinct (group_id, name)`. Do not call it `cfg_addon_group_name_key`: the new table already creates that name.
  - `cfg_addon_option_is_single check (group_id is null or max_quantity = 1)`.
  - Row Level Security, an Admin policy and grants per column as on `cfg_addon`, without delete. The trigger `cfg_addon_group_log_change` records `addon_group_created` and `addon_group_updated`, so extend `aud_activity_log_action_check`.
  - `set_booking_addons`: keep the order "remove first, then add", which makes a swap possible. Before inserting, refuse when another line of this booking has the same `group_id`. Compare with the group **stored on the line**, not the current group of that add-on. Save the name as `concat_ws(': ', group name, option name)`.
  - `list_public_addons`: order by `coalesce(group order, add-on order)`, `coalesce(group name, add-on name)`, add-on order, add-on name. Repeat its grants.
  - Bookings with add-ons get another version once, because the lines have a new field. An Admin page that is open during the release needs a reload, as in part 1.

- [ ] **Step 4: Extend the fixtures.** Clean-up removes groups by `runId` after their add-ons, and their history by `details -> 'after' ->> 'id'`.
- [ ] **Step 5: Apply and run step 2 again.** Expected: PASS, including all older add-on subtests without changes.
- [ ] **Step 6: Update `supabase/README.md`** and commit: `feat(addons): offer services with options`

### Task 3: Changed totals in the database

**Files:** create `<timestamp>_changed_totals.sql`. Test in `bookings`. Update `supabase/README.md`.

**Interfaces:**

- Produces:
  - `approve_booking_request(target_request_id uuid, reviewed_version text, customer_informed boolean default false)`.
  - `PT409` with detail `TOTAL_CHANGE_NOT_CONFIRMED`.
  - `approved_total_sen integer`, or null, as the last column of `vw_booking_request` and `list_own_bookings()`.
  - `list_own_bookings()` also adds `printed_invitations integer` and `storage_gb integer` from the agreed package.
  - History action `request_reapproved` with `before` and `after` as `{ total_sen }`, and `customer_informed: true`.

- [ ] **Step 1: Write the failing tests** in `bookings`
  - "a changed total ends the approval", once with an add-on and once with a package: the status becomes `submitted`, `approved_total_sen` keeps the old amount, and `confirm_booking_payment` returns `REQUEST_NOT_APPROVED`.
  - "a correction with the same total keeps the approval": swap two options with equal prices, and correct the venue. The status stays `approved`.
  - "approving again needs the customer to know": without the confirmation `TOTAL_CHANGE_NOT_CONFIRMED`, with it `approved`, and payment of the new total works. The record contains both totals, the confirmation and the Admin.
  - "a total that returns to the old amount still needs a new approval".
  - "a confirmation never covers a total that was not seen": read the version, correct the add-ons again, then approve with `customer_informed: true` and the old version. Expected: `REQUEST_CHANGED`.
  - "a first approval needs no confirmation", with only the two old parameters. This is what the current website sends.
  - "approving does not change the version".
  - `list_own_bookings` returns the four values of the contract to the customer.

- [ ] **Step 2: Run** `node --test supabase/tests/bookings.integration.test.mjs`. Expected: the new subtests fail, the first because the status is still `approved`.
- [ ] **Step 3: Write the migration**
  - Set `approved_total_sen` to the current total for bookings that are `approved` at that moment.
  - `booking_version` hashes the row without `status` **and** `approved_total_sen`.
  - `end_changed_approval(target_request_id uuid) returns boolean` is internal. It sets an approved booking to `submitted` when the approved total differs from the current one, and tells whether it did. `correct_booking_addons` and `correct_request_package` call it after their change, and record the answer as `approval_ended`.
  - `correct_request_package` records `before` and `after` as objects with `package_id`, `package_name` and `total_sen`. Older records have plain IDs there, which `list_event_history` already skips.
  - `record_booking_request` sets the approved total when an Admin creates an approved booking.
  - Drop the function with two parameters before creating the one with three. With both present, a call with two parameters is ambiguous. Repeat the grants, and give `end_changed_approval` none.
  - `list_event_history` allows `total_sen`. Extend the action check with `request_reapproved`.

- [ ] **Step 4: Apply and run all database and function tests**, as listed in the README. Expected: PASS. An older subtest that corrects an approved booking and then pays must now approve again. Change only that step, and name each such subtest in the report.
- [ ] **Step 5: Update `supabase/README.md`** and commit: `feat(bookings): approve again after a changed total`

### Task 4: Printed invitations for Admins

**Files:** `features/packages/*`, `event.service.ts`, `event-detail.component.ts`, `event-history.component.ts`, `event-feedback.ts`, the package and event demo services, and their specs.

**Interfaces:**

- Consumes: Task 1.
- Produces: `printedInvitations: number` on `PackageOption` (so also on `Package` and `PublicPackage`) and on `AdminEvent`. `storageGb: number` moves from `Package` to `PackageOption`. `formatPrintedInvitations(count: number): string` in `package-feedback.ts` returns "20 printed invitations", "1 printed invitation" or "No printed invitations".

- [ ] **Step 1: Write the failing tests**
  - `package-validation.spec.ts`: 0 is valid. Empty, `-1` and `1.5` give "Enter a whole number, 0 or more."
  - `package.service.spec.ts`: the column is read and written.
  - `package-pages.spec.ts`: a new package starts with 0, and the list shows "20 printed invitations".
  - Event specs: the event page shows the number. The history shows "Printed invitations: 20 → 50" and, for `total_sen`, "Total: RM 105 → RM 205" through `formatRm`.

- [ ] **Step 2: Run** `npx ng test --watch=false`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The field "Printed invitations" has the hint "How many printed cards the package includes. Enter 0 for none." The storage field gets the hint "Customers see this limit." Remove the comment that storage is for Admins only. Labels: `printed_invitations` is "Printed invitations", `total_sen` is "Total", `request_reapproved` is "New total approved. The customer was told".
- [ ] **Step 4: Run step 2 again.** Expected: PASS. Commit: `feat(admin): manage printed invitations`

### Task 5: Service options in Admin and booking forms

**Files:** `features/addons/*` with the new `addon-group-edit.component.ts`, `portal.routes.ts`, `booking-request.component.ts`, `booking-feedback.ts`, `booking.service.ts`, `own-booking.service.ts`, the add-on demo service, and their specs.

**Interfaces:**

- Consumes: Task 2.
- Produces:

  ```ts
  export interface AddonGroup {
    id: string;
    name: string;
    description: string;
    displayOrder: number;
  }
  // AddonOption gains:
  group: (Pick<AddonGroup, 'id' | 'name' | 'description'>) | null;
  /** The name in a booking, such as "Ice cream booth: 200 servings". */
  lineName: string;
  // Addon gains displayOrder: number. AddonValues has groupId: string | null in place of group and lineName.
  // An agreed line of a booking gains groupId: string | null.
  ```

  `AddonService` adds `listGroups()`, `getGroup(id)`, `createGroup(values)` and `updateGroup(id, values)`, with the same result types as add-ons. `toAddonLines` uses `lineName`. Error kind `option-conflict`: "Choose one option of each service."

- [ ] **Step 1: Write the failing tests**
  - `addon-choice`: a group appears once with its name, a radio button per option and "None". Choosing another option clears the first. "None" clears both. Loose add-ons keep the tick box or quantity.
  - `addon-validation.spec.ts`: a line is named "Ice cream booth: 200 servings". An option in a group with a maximum above 1 gives "An option of a service has a maximum of 1."
  - Booking page: an agreed option that is no longer sold stays selected. An agreed line without a group appears as its own tick box, also when the add-on has a group now. Its name stays as agreed, without a second prefix.
  - Admin pages: create and edit a group, choose the service of an add-on, and see a repeated name reported. The list shows options below their service in display order.

- [ ] **Step 2: Run** `npx ng test --watch=false`. Expected: the new tests fail.
- [ ] **Step 3: Implement**
  - Routes `addons/groups/new` and `addons/groups/:groupId`, with the guards of the other add-on routes. Admins see "service" for a group and "option" for its add-ons.
  - The add-on form gets "Service" with the first choice "None, sold on its own", and "Order in the list". When a service is chosen, the maximum becomes 1 and its field is hidden.
  - `addonOptionsFor` keeps the group only when the agreed `groupId` equals the current one. For agreed lines, `lineName` is the agreed name.
  - Radio groups use `fieldset` and `legend`, work with the keyboard, and have a unique `name` per service.

- [ ] **Step 4: Run step 2 again.** Expected: PASS. Commit: `feat(addons): choose one option per service`

### Task 6: Changed totals on the booking pages

**Files:** `booking.service.ts`, `booking-request.component.ts`, `booking-feedback.ts`, `booking-whatsapp.ts`, `own-booking.service.ts`, `own-bookings.component.ts`, both booking demo services, and their specs.

**Interfaces:**

- Consumes: Task 3.
- Produces: `approvedTotalSen: number | null` on `BookingRequest` and `OwnBooking`. `approveRequest(reviewed: BookingRequest, customerInformed: boolean)`. Error kind `total-not-confirmed`: "Tell the customer the new total and tick the confirmation first."

- [ ] **Step 1: Write the failing tests.** "Changed" means `status === 'submitted'` with an `approvedTotalSen`.
  - The Admin page shows "Approved: RM 105. New total: RM 205." and the tick box "I told the customer about the new total". Approving without it shows the error and calls nothing.
  - After another correction the tick box is empty again.
  - A first approval shows no tick box and sends `customer_informed: false`.
  - The WhatsApp message to the customer of a changed booking contains the reference, both totals, and "Please wait for our approval before paying."
  - Saving a correction says "The total changed, so this booking needs approval again." only when the approval ended.
  - The customer's booking shows "The total changed from RM 105 to RM 205. Dua Dara will confirm it before you pay."

- [ ] **Step 2: Run** `npx ng test --watch=false`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The page decides from the booking it reads again after saving, not from its own calculation. The demo services follow the same rules.
- [ ] **Step 4: Run step 2 again.** Expected: PASS. Commit: `feat(bookings): confirm a changed total with the customer`

### Task 7: What customers see

**Files:** `public-offers.component.*`, `public-text.ts`, `package-choice.component.ts`, `booking-form.component.ts`, `own-booking.service.ts`, `own-bookings.component.ts`, `couple-event.service.ts`, `couple-package.component.ts`, and their specs.

**Interfaces:**

- Consumes: `PackageOption` from Task 4, `AddonOption` from Task 5, `list_own_bookings` from Task 3.
- Produces: `printedInvitations` and `storageGb: number | null` on `OwnBooking`, and `printedInvitations` on `CoupleEvent`.

- [ ] **Step 1: Write the failing tests**

  | Place                                        | Printed invitations | Storage limit                         |
  | -------------------------------------------- | ------------------- | ------------------------------------- |
  | Homepage card                                | Yes, when above 0   | No                                    |
  | Homepage "Compare packages"                  | Yes, 0 as "None"    | "5 GB of photo storage"               |
  | Package choice and total in the booking form | Yes, when above 0   | "5 GB of photo storage"               |
  | The customer's booking                       | Yes, when above 0   | Yes, or nothing without a package yet |
  | Couple page "Your package"                   | Yes, when above 0   | No. Limit and usage come in part 6    |

  Also: the homepage lists a service once with its options and prices. Both languages have every new text. No public text contains "fair use" or "penggunaan berpatutan".

- [ ] **Step 2: Run** `npx ng test --watch=false`. Expected: the new tests fail.
- [ ] **Step 3: Implement**
  - The comparison is a `details` element with a real table: price, printed invitations, storage, upload days, album days, themes and photo styles. On phones the table scrolls inside its own box, not the page.
  - The answer about photos per guest becomes "There is no fixed number of photos per guest. All photos together share the storage of your package." In Malay: "Tiada had tetap bilangan gambar bagi setiap tetamu. Semua gambar berkongsi storan pakej anda." The client checks the Malay text.
  - "Printing and delivery are arranged with Dua Dara on WhatsApp." appears once, where printed invitations are above 0 in the booking form.

- [ ] **Step 4: Run step 2 again.** Expected: PASS. Commit: `feat(public): show printed invitations, services and storage`

### Task 8: Verification and documentation

- [ ] **Step 1: Run everything once:** all frontend tests, all database and function tests, and the production, staging and demo builds. Expected: no failure. Report the numbers.
- [ ] **Step 2: Test the current website with the new database.** Build commit `f6f78ff` in a temporary worktree and open it in a browser against the local stack. Create a package, send a booking with a loose add-on, approve and pay it, and upgrade the event. Expected: it works without the new fields.
- [ ] **Step 3: Test the new website in a browser,** at 390 and 1280 pixels: the checklist below, keyboard use of the options, and no sideways scrolling.
- [ ] **Step 4: Update the documents.** `PROJECT_CONTEXT.md` and `DATABASE_DESIGN.md` replace the rules that storage is hidden and subject to fair use. `ACCEPTANCE_CHECKLIST.md` gets the list below. `DEPLOYMENT_READINESS.md` gets the release steps below. Commit: `docs: record packages and service options`
- [ ] **Step 5: One independent review** of the branch, with the Review Focus. Fix critical and important findings with a test first. Then stop and report. Do not push.

## Manual acceptance on staging

| #   | Check                                                                                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------- |
| P1  | An Admin creates a package with 20 printed invitations. The homepage card shows them, and the comparison also shows storage |
| P2  | An Admin creates a service with three options. Customers can pick one or none                                               |
| P3  | A booking with an option shows the full name and price to the customer, to the Admin and on WhatsApp                        |
| P4  | Changing a price or printed quantity afterwards does not change that booking                                                |
| P5  | Changing the add-ons of an approved booking to another total ends the approval, and payment is not possible                 |
| P6  | Approving again needs the confirmation. The customer sees the old and new totals before, and the history shows both after   |
| P7  | A booking from before the release can be approved and paid, and has no printed invitations                                  |
| P8  | An upgrade from 20 to 50 gives 50                                                                                           |
| P9  | Existing bookings, references, prices and events look the same as before                                                    |

## Release and rollback, after separate approval

1. Back up staging, and compare the records before and after the migrations as in part 1.
2. Apply the three migrations, then publish the website from the same commit. **Create services with options only after the website is live.** The old website shows an option without its service name.
3. If the website has a problem, set all options to inactive, then publish the previous build. The database stays: corrections are new migrations. A booking with a changed total cannot be approved on the old website, because it has no confirmation.

## Needed from the client

None of these block building. All of them are needed before selling.

- Package names, prices, printed quantities, storage, upload days and album days. Upload days must be fewer than album days.
- The services, their options and prices, such as servings of the ice cream booth.
- The supplier price per extra printed card, and the most that one booking can have.
- Approval of the Malay texts.

## Already tried

The database changes of tasks 1 to 3 were drafted and run on 27 December 2026 against the local database, in a transaction that was rolled back. These worked: one option per service, a swap at the same price, the ended approval, the refused payment, the needed confirmation, both totals in the history, an older booking paid with 0 cards, and upgrades from 20 to 50. The draft also found the name clash in Task 2. Permissions, the pages and the current website with the new database were not tried.
