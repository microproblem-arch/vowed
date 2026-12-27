# Booking References Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every booking has a permanent reference such as `VWD-2026-000123` that customers and Admins see, that Admins can search, and that cannot be mistaken for a payment reference.

**Architecture:** One migration adds an identity column and a generated `reference` to `trn_booking_request`, numbers existing bookings, and extends the existing read functions. The Angular services map the new field, and the existing booking pages show it. No new table, page or dependency.

**Tech Stack:** PostgreSQL 17 (Supabase), Angular 22 with signals, Vitest, Node test runner.

**Spec:** [Customer onboarding design](../specs/2026-12-27-customer-onboarding-design.md), sections 4, 8 and 11.

**Status: approved on 27 December 2026.**

## Global Constraints

- Format: `VWD-<year of booking in Malaysian time>-<number of at least 6 digits>`. One sequence that never restarts.
- `id`, `booking_number`, `created_at` and `reference` never change after creation, also not through direct database updates.
- `id` stays the identifier in links and functions. No function lets a customer or visitor use a reference to find a booking.
- Booking reference and payment reference stay separate. Amounts, full payment, reuse rules and history do not change.
- Only add to API contracts: the website now on staging must keep working with the new database.
- Never edit an existing migration. Do not run `supabase db reset`: it erases local data.
- Do not move or delete the tag `stage-1-core-accepted`. Work on a new branch `vowed-booking-references`, created from `vowed-manual-booking`.
- Do not push, merge, deploy, or touch staging. Commit messages end with the attribution line of the session.
- Nothing from parts 2 to 6: no printed invitations, groups, registration, or emails.

## Review Focus

1. **A bank's text that contains the booking reference,** such as `MBB123 VWD-2026-000003`, is a real payment reference and must be accepted (Task 1).
2. **An Admin page opened before the release:** its approval returns `REQUEST_CHANGED`, because the version covers the new columns. Reloading must fix it (Task 1 checks that the version is then stable).
3. **A search with more than 25 results** keeps the search on the next page (Task 3).
4. **An older event without a booking** opens normally and shows no reference (Task 3).
5. **A slow earlier search** that answers after a newer one must not replace it (Task 3).

## Files

| File                                                                                                                            | Change                  |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `supabase/migrations/<timestamp>_booking_references.sql`                                                                        | New                     |
| `supabase/tests/bookings.integration.test.mjs`                                                                                  | New subtests            |
| `src/app/features/bookings/booking.service.ts`, `booking-feedback.ts`                                                           | Field, search, error    |
| `src/app/features/events/event.service.ts`, `event-feedback.ts`                                                                 | Error only              |
| `src/app/features/payments/own-booking.service.ts`                                                                              | Field                   |
| `src/app/core/demo/demo-reference.ts`                                                                                           | New, for the demo build |
| `src/app/core/demo/demo-booking.service.ts`, `demo-own-booking.service.ts`                                                      | Field and search        |
| `booking-list`, `booking-request`, `customer-bookings`, `booking-payment` in `features/bookings`                                | Display and search      |
| `src/app/features/events/event-detail.component.ts`                                                                             | Display                 |
| `src/app/features/payments/own-bookings.component.ts`                                                                           | Display                 |
| `src/app/features/bookings/booking-whatsapp.ts`                                                                                 | Message                 |
| `supabase/README.md`, `supabase/DATABASE_DESIGN.md`, `PROJECT_CONTEXT.md`, `DEPLOYMENT_READINESS.md`, `ACCEPTANCE_CHECKLIST.md` | Documentation           |

---

### Task 1: References in the database

**Files:**

- Create: `supabase/migrations/<timestamp>_booking_references.sql` with `npx supabase migration new booking_references`
- Modify: `supabase/README.md` (Bookings and events)
- Test: `supabase/tests/bookings.integration.test.mjs`

**Interfaces produced:**

- `get_booking_request` and `list_booking_requests` rows, and `list_own_bookings` rows, have `reference text`.
- `list_booking_requests(request_status, target_customer_id, page_limit, page_offset, reference_search text default null)`
- Error detail `BOOKING_REFERENCE_GIVEN` with HTTP 409, from `confirm_booking_payment`, `upgrade_event` and `correct_payment`.

- [ ] **Step 1: Write the failing tests** inside the existing top-level test. They use its helpers `submit`, `record`, `confirm`, `book`, `readRequest`, `createPackage` and `detailsCode`. Import `changeLocalDatabase` from `local-supabase.mjs`.

```js
await t.test('every booking gets its own permanent reference', async () => {
  const ids = await Promise.all([submit(), submit(), record(), record(), submit()]);
  const references = await Promise.all(ids.map(async (id) => (await readRequest(id)).reference));
  assert.equal(new Set(references).size, 5);
  const year = dateFromToday(0).slice(0, 4);
  for (const reference of references) {
    assert.match(reference, new RegExp(`^VWD-${year}-\\d{6,}$`));
  }

  // Also the database owner cannot change what a reference is made of.
  for (const change of [
    "created_at = '2020-01-01'",
    'booking_number = default',
    'id = gen_random_uuid()',
  ]) {
    await assert.rejects(
      changeLocalDatabase([
        `update public.trn_booking_request set ${change} where id = '${ids[0]}'`,
      ]),
    );
  }
  for (const { client } of [couple, admin, { client: trusted }]) {
    const attempt = await client
      .from('trn_booking_request')
      .update({ reference: 'VWD-2026-000001' })
      .eq('id', ids[0]);
    assert.notEqual(attempt.error, null);
  }
  assert.equal((await readRequest(ids[0])).reference, references[0]);
});

await t.test('a reference and version survive approval, payment and closing', async () => {
  const paid = await submit();
  const { reference, version } = await readRequest(paid);
  assert.equal((await approve(paid)).error, null);
  assert.equal((await readRequest(paid)).version, version);
  const { data: eventId } = await confirm(paid);
  const cancel = { target_event_id: eventId, change_reason: 'Called off' };
  assert.equal((await rpc('cancel_event', cancel)).error, null);
  assert.equal((await readRequest(paid)).reference, reference);

  const declined = await record();
  const before = (await readRequest(declined)).reference;
  const decline = { target_request_id: declined, change_reason: 'Not available' };
  assert.equal((await rpc('decline_booking_request', decline)).error, null);
  assert.equal((await readRequest(declined)).reference, before);

  const withdrawn = await submit();
  const own = (await readRequest(withdrawn)).reference;
  const withdraw = { target_request_id: withdrawn };
  assert.equal((await rpc('withdraw_booking_request', withdraw, couple)).error, null);
  assert.equal((await readRequest(withdrawn)).reference, own);
});

await t.test('an Admin finds a booking by its reference, and nobody else can', async () => {
  const id = await submit();
  const { reference } = await readRequest(id);
  const find = async (reference_search) =>
    (await rpc('list_booking_requests', { reference_search, page_limit: 100 })).data;
  for (const term of [reference, ` ${reference.toLowerCase()} `, reference.replaceAll('-', ' ')]) {
    assert.deepEqual(
      (await find(term)).map((request) => request.id),
      [id],
      term,
    );
  }
  assert.ok((await find(reference.slice(-6))).some((request) => request.id === id));
  for (const nothing of ['%', '_', '--', 'VWD-1999-000001']) {
    assert.deepEqual(await find(nothing), [], nothing);
  }
  assert.ok((await find('  ')).length > 1, 'An empty search lists everything');

  const search = { reference_search: reference };
  for (const account of [{ client: anonymous }, couple, { client: trusted }]) {
    assert.equal((await rpc('list_booking_requests', search, account)).error?.code, '42501');
  }
  const own = await rpc('list_own_bookings', {}, couple);
  assert.equal(own.data.find((booking) => booking.id === id).reference, reference);
  const foreign = await otherCouple.client
    .from('trn_booking_request')
    .select('id')
    .eq('reference', reference);
  assert.deepEqual(foreign.data, []);
});

await t.test('a booking reference is never accepted as a payment reference', async () => {
  const id = await record();
  const { reference } = await readRequest(id);
  for (const paid_reference of [
    reference,
    ` ${reference.toLowerCase()} `,
    reference.replaceAll('-', ' '),
  ]) {
    assert.equal(detailsCode(await confirm(id, { paid_reference })), 'BOOKING_REFERENCE_GIVEN');
  }
  assert.deepEqual(await eventsOf(id), []);
  // Banks can put the customer's text next to their own reference.
  const booked = await confirm(id, { paid_reference: `MBB-${randomUUID()} ${reference}` });
  assert.equal(booked.error, null);

  const [purchase] = (await readEvent(booked.data)).trn_event_purchase;
  const corrected = await rpc('correct_payment', {
    target_purchase_id: purchase.id,
    new_reference: reference,
    new_paid_on: purchase.purchased_on,
    change_reason: 'Typing mistake',
  });
  assert.equal(detailsCode(corrected), 'BOOKING_REFERENCE_GIVEN');
  const larger = await createPackage('Larger', { storage_allocation_gb: 60 });
  const upgrade = await rpc('upgrade_event', {
    target_event_id: booked.data,
    target_package_id: larger.id,
    paid_amount_sen: 3000,
    paid_reference: reference,
    paid_on: dateFromToday(0),
  });
  assert.equal(detailsCode(upgrade), 'BOOKING_REFERENCE_GIVEN');
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `node --test supabase/tests/bookings.integration.test.mjs`
Expected: the four new subtests fail because `reference` is missing. The others pass.

- [ ] **Step 3: Write the migration.** This SQL ran successfully on a copy of the local schema. Keep its order.

```sql
-- Existing bookings are numbered by creation, before new ones get their number automatically.
alter table public.trn_booking_request add column booking_number bigint;

update public.trn_booking_request as request
set booking_number = numbered.position
from (
    select id, row_number() over (order by created_at, id) as position from public.trn_booking_request
) as numbered
where numbered.id = request.id;

alter table public.trn_booking_request
    alter column booking_number set not null,
    alter column booking_number add generated always as identity;

select setval(
    pg_get_serial_sequence('public.trn_booking_request', 'booking_number'),
    coalesce(max(booking_number), 0) + 1,
    false
)
from public.trn_booking_request;

alter table public.trn_booking_request
    add column reference text not null generated always as (
        'VWD-' || extract(year from created_at at time zone 'Asia/Kuala_Lumpur')::integer::text || '-'
        || lpad(booking_number::text, greatest(6, length(booking_number::text)), '0')
    ) stored,
    add constraint trn_booking_request_booking_number_key unique (booking_number),
    add constraint trn_booking_request_reference_key unique (reference);

-- The reference is calculated from the number and creation time, so neither may change.
create function public.keep_booking_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    raise integrity_constraint_violation using
        message = 'The ID, number and creation time of a booking cannot change.';
end;
$$;

create trigger trn_booking_request_keep_identity
before update on public.trn_booking_request
for each row
when (
    (old.id, old.booking_number, old.created_at) is distinct from (new.id, new.booking_number, new.created_at)
)
execute function public.keep_booking_identity();
```

Then, in the same file, copy the current versions of these and change only what is listed:

| Object                      | Current version in | Change                                                                                                                                                                                                                                        |
| --------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `refuse_repeated_payment()` | `20261227100000`   | `create or replace`. After the first `if` block, raise `PT409` with detail `BOOKING_REFERENCE_GIVEN` and the message `This is a booking reference. Enter the reference of the payment.` when `reference ~ '^vwd[ -]*[0-9]{4}[ -]*[0-9]{6,}$'` |
| `vw_booking_request`        | `20261225110000`   | `create or replace view` with `request.reference` as the **last** column. `get_booking_request` then returns it without a change                                                                                                              |
| `list_booking_requests`     | `20261225110000`   | Drop and create with `reference_search text default null` as the last parameter, and the condition below                                                                                                                                      |
| `list_own_bookings`         | `20261225110000`   | Drop and create with `reference text` as the last column                                                                                                                                                                                      |

```sql
declare
    -- Spaces and hyphens do not matter. Null without a search.
    wanted constant text := upper(regexp_replace(nullif(btrim(reference_search), ''), '[[:space:]-]', '', 'g'));
-- in the where clause:
        and (wanted is null or (wanted <> '' and strpos(replace(request.reference, '-', ''), wanted) > 0))
```

`strpos` treats `%` and `_` as normal characters, unlike `like`.

End with the access rules: revoke everything on the trigger function and both recreated functions from `public, anon, authenticated, service_role`. Grant `execute` on the two recreated functions to `authenticated`, and `select (reference)` on `trn_booking_request` to `authenticated`. Do not grant `booking_number`.

- [ ] **Step 4: Apply it to the local database and check the existing bookings.** Count the bookings before and after. The number must not change.

```bash
npx supabase migration up
npx supabase db query "select count(*) as bookings, count(distinct reference) as references_, count(*) filter (where booking_number <> expected) as wrong_order from (select reference, booking_number, row_number() over (order by created_at, id) as expected from public.trn_booking_request) as numbered"
```

Expected: `bookings` equals `references_`, and `wrong_order` is 0. Run this before any new booking is made.

- [ ] **Step 5: Run all database suites that use bookings.** The first three do not depend on each other. The settings suite pauses publishing, so it runs alone afterwards.

```bash
node --test supabase/tests/bookings.integration.test.mjs supabase/tests/events.integration.test.mjs supabase/tests/event-management.integration.test.mjs
node --test supabase/tests/settings.integration.test.mjs
```

Expected: all pass.

- [ ] **Step 6: Document the contract** in `supabase/README.md`: the format, that it is permanent and not an authorization, the `reference_search` parameter, the new error, and that the columns must never be removed and created again because bookings would get other numbers.

- [ ] **Step 7: Commit** the migration, test and README: `feat(bookings): give every booking a permanent reference`

---

### Task 2: References in the services

**Files:**

- Modify: `booking.service.ts`, `booking-feedback.ts`, `event.service.ts`, `event-feedback.ts`, `own-booking.service.ts`, `demo-booking.service.ts`, `demo-own-booking.service.ts`
- Create: `src/app/core/demo/demo-reference.ts`
- Test: `booking.service.spec.ts`, `event.service.spec.ts`, `own-booking.service.spec.ts`. Add `reference` to the fixtures of `booking-pages.spec.ts` and `own-booking-pages.spec.ts`

**Interfaces:**

- Consumes: the row fields, parameter and error of Task 1.
- Produces:
  - `BookingRequest.reference: string` and `OwnBooking.reference: string`
  - `BookingFilter.reference?: string`
  - `'booking-reference-given'` in `BookingErrorKind` and `EventErrorKind`
  - `demoReference(position: number): string`

- [ ] **Step 1: Write the failing tests**
  - `booking.service.spec.ts`: add `reference: 'VWD-2026-000123'` to `row`, and expect it in `getRequest`. Update the expected body in "asks for one extra row to detect a next page" with `reference_search: null`. Add:

```ts
it('searches by reference', async () => {
  respond(200, [row]);
  await service.listRequests({ reference: '000123' }, 0);
  expect(sent().body).toMatchObject({ request_status: null, reference_search: '000123' });
});
```

- Add `[409, { code: 'PT409', details: 'BOOKING_REFERENCE_GIVEN' }, 'booking-reference-given']` to the error table of `booking.service.spec.ts`, and the same detail to the table of `event.service.spec.ts`.
- `own-booking.service.spec.ts`: `listBookings()` maps `reference: 'VWD-2026-000123'` from a complete `list_own_bookings` row.

- [ ] **Step 2: Run them and see them fail**

Run: `npm test -- --watch=false`
Expected: failures only about the new field, parameter and error.

- [ ] **Step 3: Implement.** Map `reference` in `toRequest` and `toOwnBooking`. Send `reference_search: filter.reference ?? null`. Use this text in both message lists:

> This is a Vowed booking reference. Enter the reference from the bank or the receipt.

- [ ] **Step 4: Update the demo services.** `demoReference` returns `VWD-2026-` and the number with 6 digits. New demo bookings count up. `DemoBookingService.listRequests` applies `filter.reference` with the same rule as the database: spaces and hyphens removed, any part matches.

- [ ] **Step 5: Run** `npm test -- --watch=false`. Expected: all pass.

- [ ] **Step 6: Commit:** `feat(bookings): read and search booking references`

---

### Task 3: Admin pages

**Files:**

- Modify: `booking-list.component.ts`, `booking-request.component.ts`, `customer-bookings.component.ts`, `booking-payment.component.ts`, `event-detail.component.ts`
- Test: `booking-pages.spec.ts`, `event-pages.spec.ts`

**Interfaces:** Consumes `BookingRequest.reference` and `BookingFilter.reference` from Task 2.

**Behaviour**

- **List:** the reference is the first line of the Event cell, above the event name. A form above the status buttons has a field labelled "Booking reference" (`name="reference"`) and a **Search** button.
- Searching looks at **every** status, so it selects "All". Paging keeps the search. Choosing a status or pressing **Clear** ends the search. Clear returns to "Unpaid". Submitting an empty field does the same as Clear.
- No result: "No booking has this reference."
- The field text and the applied search are separate signals, so typing without submitting changes nothing. `latestRequest` already ignores late answers.
- **Booking page and event page:** the reference is in the header, below the title, as "Booking reference VWD-…". The event page takes it from the booking that it already loads for the add-ons, so `get_event` does not change.
- **Bookings of a customer:** the reference is above the event name in the unpaid table.
- **Payment form:** the hint becomes "Use the bank's reference, not the booking reference. Each payment can be recorded once."

- [ ] **Step 1: Write the failing tests** in `booking-pages.spec.ts`. The fixture has `reference: 'VWD-2026-000123'`.

```ts
it('finds a booking by reference in every status, also on the next page', async () => {
  bookings.listRequests.mockResolvedValue(ok({ requests: [request], hasNextPage: true }));
  const page = await open('/admin/bookings');
  expect(page.view().querySelector('tbody')?.textContent).toContain('VWD-2026-000123');
  await page.fill('reference', ' 000123 ');
  expect(bookings.listRequests).toHaveBeenCalledTimes(1);
  await page.submit();
  const search = { status: undefined, reference: '000123' };
  expect(bookings.listRequests).toHaveBeenLastCalledWith(search, 0);
  await page.click('Next');
  expect(bookings.listRequests).toHaveBeenLastCalledWith(search, 25);
  await page.click('Clear');
  expect(bookings.listRequests).toHaveBeenLastCalledWith({ status: 'open' }, 0);
});

it('says when no booking has the reference', async () => {
  const page = await open('/admin/bookings');
  bookings.listRequests.mockResolvedValue(ok({ requests: [], hasNextPage: false }));
  await page.fill('reference', '999999');
  await page.submit();
  expect(page.text()).toContain('No booking has this reference.');
});

it('ignores an earlier search that answers late', async () => {
  const page = await open('/admin/bookings');
  let finish!: (result: Awaited<ReturnType<BookingService['listRequests']>>) => void;
  bookings.listRequests.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  await page.fill('reference', '000001');
  await page.submit();
  await page.fill('reference', '000123');
  await page.submit();
  finish(ok({ requests: [], hasNextPage: false }));
  await new Promise((resolve) => setTimeout(resolve));
  expect(page.view().querySelector('tbody')?.textContent).toContain('VWD-2026-000123');
});
```

Also expect the reference on `/admin/bookings/r1` and `/admin/customers/c1/bookings`. For a `booking-reference-given` failure of `confirmPayment`, expect "This is a Vowed booking reference." and that the form keeps its values.

In `event-pages.spec.ts`: `getRequest` returns `{ addons, reference: 'VWD-2026-000123' }`, and the page shows it. With `bookingRequestId: null`, the page shows the event and no text "Booking reference".

- [ ] **Step 2: Run** `npm test -- --watch=false`. Expected: only the new tests fail.
- [ ] **Step 3: Implement the behaviour above** with the existing `vw-field`, `vw-input` and `vw-btn` styles.
- [ ] **Step 4: Run** `npm test -- --watch=false`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(admin): show and search booking references`

---

### Task 4: Customer bookings and WhatsApp

**Files:**

- Modify: `own-bookings.component.ts`, `booking-whatsapp.ts`
- Test: `own-booking-pages.spec.ts`, `booking-pages.spec.ts`

**Interfaces:** Consumes `OwnBooking.reference`. `BookingSummary` in `booking-whatsapp.ts` gets `reference: string`.

**Behaviour**

- Each booking shows "Booking reference VWD-…" under its name, in every status. The text can be selected and copied.
- After sending: "Your booking is saved. Its reference is **VWD-…**." If the booking cannot be read back, the sentence about the reference is left out and the rest stays.
- Approved bookings add: "Write the booking reference in your payment details if your bank allows it."
- The message has the reference directly after the greeting, for customers and Admins:

```text
Hello Dua Dara, this is about my Vowed booking.
Booking: VWD-2026-000123
Event: Sanding
Date: 12 September 2090
Venue: Dewan Seri
Total: RM 119
```

- The WhatsApp links on the homepage do not change, because there is no booking yet.

- [ ] **Step 1: Update and add tests**
  - "offers WhatsApp with the booking details once the booking is saved": expect exactly the message above, and the reference in the saved notice.
  - "links each booking to WhatsApp": give the second booking `VWD-2026-000124`, and expect line 1 of the messages to be `Booking: VWD-2026-000123` and `Booking: VWD-2026-000124`.
  - "says that the booking is saved, without WhatsApp, when it cannot be read back": expect no "Its reference is".
  - Admin test "links the customer's number to WhatsApp": also expect `Booking: VWD-2026-000123`.
- [ ] **Step 2: Run** `npm test -- --watch=false`. Expected: only these tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test -- --watch=false`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(couple): show the booking reference and send it on WhatsApp`

---

### Task 5: Documents and full verification

**Files:**

- Modify: `PROJECT_CONTEXT.md`, `supabase/DATABASE_DESIGN.md`, `DEPLOYMENT_READINESS.md`, `ACCEPTANCE_CHECKLIST.md`

- [ ] **Step 1: Run every remaining check.** Start the function server first, because the customer and media suites need it, and wait until a `POST` to `create-customer` returns `401`. The settings suite again runs alone at the end.

```bash
npx prettier --check src supabase/tests docs
npm test -- --watch=false
npm run build
npm run build:demo
npm run build:staging
node --test supabase/tests/bookings.integration.test.mjs supabase/tests/events.integration.test.mjs supabase/tests/event-management.integration.test.mjs supabase/tests/guests.integration.test.mjs supabase/tests/packages.integration.test.mjs supabase/tests/profiles.integration.test.mjs supabase/tests/customers.integration.test.mjs supabase/tests/media.integration.test.mjs
node --test supabase/tests/settings.integration.test.mjs
```

Expected: all pass. Report the real numbers, and say what did not run.

- [ ] **Step 2: Test the current website with the new database.** Check out `vowed-manual-booking` in a separate worktree and start it against the local database. As an Admin, open **Bookings**, approve one, and confirm its payment. As a couple, open the bookings and send one. Nothing may break.
- [ ] **Step 3: Update the documents.**
  - `PROJECT_CONTEXT.md`: current state, test results, and that parts 2 to 6 are not built.
  - `DATABASE_DESIGN.md`: the columns, the trigger, and why the year is the booking year.
  - `DEPLOYMENT_READINESS.md`: the release steps below.
  - `ACCEPTANCE_CHECKLIST.md`: the manual checks below.
- [ ] **Step 4: Commit:** `docs: record booking references`
- [ ] **Step 5: Stop and hand over.** Do not push, merge or deploy.

## Release and going back (needs separate approval)

1. Save a backup as described in `DEPLOYMENT_READINESS.md`, and count bookings, and events without a booking.
2. Apply the migration. The website on staging keeps working.
3. Run the query of Task 1, Step 4, on staging before anyone makes a new booking.
4. Deploy the website. Admins reload open booking pages.

**To go back, deploy the previous website and keep the database.** Never drop the two columns once a customer has seen a reference. In a test, removing and adding them again changed `VWD-2026-000002` to `VWD-2026-000022`. Correct database problems with a new migration.

## Manual acceptance checks

| #   | Step                                                                    | Expected                                                                                 |
| --- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1   | Open a booking from before the release, as Admin and as customer        | The same reference in both                                                               |
| 2   | Send a booking as a customer                                            | The reference appears, and is the next number                                            |
| 3   | Press **Continue on WhatsApp** on a real phone                          | The message has the reference, and nothing is sent by itself                             |
| 4   | Send a booking without opening WhatsApp                                 | The Admin still finds it                                                                 |
| 5   | Search with the full reference, lower case, spaces, and the last digits | The booking is found, also when it is cancelled or paid                                  |
| 6   | Enter the booking reference as payment reference                        | Refused with an explanation. The form keeps its values                                   |
| 7   | Confirm the payment with the bank's reference                           | The draft event shows the booking reference, and its purchase shows the bank's reference |
| 8   | Look at the pages on a small phone and with the keyboard only           | Readable, and everything can be reached                                                  |
