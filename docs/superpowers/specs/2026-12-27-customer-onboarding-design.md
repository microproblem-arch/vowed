# Customer onboarding, booking and payment: technical design

**Status: direction approved on 27 December 2026, with the decisions in [section 12](#12-decisions).** Nothing is built. Each part still needs its own approval before it starts. The registration design in section 3 is approved in principle. Before it is built, it needs a separate review of session invalidation, existing accounts, passwordless login and the protection of Admin accounts.

Goal: a visitor can choose a package, register, and send a booking without an Admin creating the account first. Admins then only check availability, approve, and confirm the payment.

Not included: Google sign-in, payment gateways, deposits, part payments, refunds, stock, suppliers, scheduling, and limits per guest.

The accepted Stage 1 version is the tag `stage-1-core-accepted` (`d1d83c0`). Do not move or delete it.

## Summary

About half of the brief is already built and accepted. The booking, approval, payment and event steps stay as they are. The new work is:

| Part                            | Approach                                                                                                | Size   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- | ------ |
| Booking reference               | A generated column that the database fills in and refuses to change                                     | Small  |
| Printed invitations in packages | One number on the package, copied to bookings and events like the other contents                        | Small  |
| Service options                 | Each option is an add-on, and a group makes customers pick one                                          | Medium |
| Registration and recovery       | A code by email proves the inbox first. Only then does the customer choose a password and get a profile | Large  |
| Customer journey                | Public pages at `/book` that reuse the existing booking parts                                           | Large  |
| Booking emails                  | A queue in the database and one sending function, switched off until approved                           | Medium |

**Three points still need attention:**

1. **Downloads must work before customers can lose their album, and media cleanup before the first retention and grace period ends.** Neither is built.
2. **The approved prototype is not in the repository.** The only booking mockup, `design/vowed-ui/design/screens/couple/04-booking-request.html`, shows guest capacity and photo allowances, which were rejected. The prototype is needed before part 4.
3. **Registration in public depends on an email provider.** Staging sends through a personal Gmail account.

## 1. Gap analysis

| Brief                                 | Now                                                                  | Gap                                                                     |
| ------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Public packages and add-ons           | Homepage, `list_public_packages`, `list_public_addons`               | Choosing them. The only action is a WhatsApp link                       |
| Self-registration                     | Sign-up is off. Only the `create-customer` function makes a customer | All of it                                                               |
| Email verification                    | Only through an invitation                                           | All of it                                                               |
| Password recovery                     | None                                                                 | All of it                                                               |
| Password rules                        | 10 characters, a letter and a number                                 | None. Reuse them                                                        |
| Admin-assisted accounts               | Accepted                                                             | None. Keep                                                              |
| Booking request                       | `submit_booking_request` sets prices and refuses a changed total     | Reference and verified email                                            |
| Booking reference                     | None. Name and date identify a booking                               | All of it, with existing bookings                                       |
| Approval, payment, draft event        | Accepted                                                             | Only the reference and printed invitations                              |
| Full payment, no reuse, audit history | Enforced in the database                                             | Refuse a booking reference typed as a payment reference                 |
| Printed invitations                   | None                                                                 | Column, snapshot, entitlement and screens                               |
| Quantity add-ons                      | Built                                                                | None                                                                    |
| Services with options                 | None. Each add-on stands alone                                       | Groups, and one choice per group                                        |
| Storage limit per event               | Enforced on every upload                                             | Show the limit to customers, and the actual usage to couples and Admins |
| Approved total that changes           | The booking stays approved, and nobody has to tell the customer      | Approve again, and confirm that the customer knows                      |
| WhatsApp messages                     | Built for customers and Admins                                       | Add the reference                                                       |
| Booking emails                        | Three designs that nothing sends                                     | Queue, sender and provider                                              |

**Already recorded as open, and still open:** correcting a payment reference frees the old one for a new booking, and the steps in `ACCEPTANCE_CHECKLIST.md` (Android, refused payment reuse) have not passed by hand.

## 2. Workflows

### Customer

```text
/book            1 Package
/book/extras     2 Enhance Your Wedding (can be skipped)
                   Register or log in -> enter the code from the email
/book/details    3 Wedding details
/book/review     4 Review and send -> VWD-2026-000123 -> Continue on WhatsApp
```

Package and add-ons come before the account and the wedding details, as decided. Personal details are then entered only after sign-in, so nothing personal is stored in the browser beforehand.

A signed-in customer skips the account step. `/couple/bookings/new` redirects to `/book`. An Admin who opens `/book` can look at packages but not send a booking.

### Admin

1. Find the booking by status or reference.
2. Check the date and services by hand. Correct the booking if needed.
3. Approve it, and send the payment instructions on WhatsApp.
4. Check the bank account, then enter the amount, payment reference and date.
5. Vowed creates the private draft event.

Only the search and the displayed reference are new, and one rule for changed totals.

**When the total of an approved booking changes** (new package or add-ons):

1. The booking goes back to `submitted`, so its payment cannot be confirmed.
2. The Admin page and the customer's booking show the approved total next to the new one. The approved total is already in the history.
3. The WhatsApp link contains the revised total.
4. Approving again needs the confirmation "I told the customer about the new total". `approve_booking_request` refuses without it (`CUSTOMER_NOT_INFORMED`) and records it with the Admin's name.
5. The confirmation is also needed when the package or add-ons change but the total stays the same. That booking stays approved, and `confirm_booking_payment` asks for the confirmation. The column `customer_update_needed` remembers it.

Corrections that keep the total, such as the venue, keep the approval. Vowed cannot prove that a WhatsApp message was read, so the record shows who confirmed it. `create_booking_request` stays for customers who book by phone.

### Booking status

No new status. `submitted` → `approved` → `booked`, or `declined`, `cancelled` or `withdrawn`. "Awaiting payment" is the text for `approved`.

## 3. Registration and authentication

### What was tested

The scenarios ran on Supabase Auth v2.200.0, the version of the local stack, in separate containers that are deleted again.

| Scenario                                                                                           | Result                                                                                                          |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Usual sign-up.** An attacker registers the email first, then the owner registers and verifies it | **Unsafe.** The attacker's password works, and the owner's does not                                             |
| **Code first.** The attacker registers first, then the owner asks for a code                       | Safe. Auth deletes the attacker's password when the owner asks                                                  |
| The attacker registers after the owner asked for a code                                            | Safe. The attacker's password is ignored                                                                        |
| Both at the same moment, 30 times                                                                  | Safe in all 30. The owner's request failed once with an error and worked on the second try                      |
| The owner stops after the code, before choosing a password                                         | Safe. Nobody can log in with a password. A new code continues, and saving the password ends the earlier session |
| Two codes requested                                                                                | Only the newest works, and only once                                                                            |
| An invited customer registers instead                                                              | Works, and stays the same account                                                                               |
| Asking for a code with a known and an unknown email                                                | Same answer                                                                                                     |

So the email can be verified before a permanent password exists, and this replaces the earlier proposal to save the password twice.

### Approaches

| Approach                                                                    | Trade-off                                                                                      |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **A. Code first, then the password. Recommended**                           | Closes the takeover above with standard Auth functions. The password is asked on a second step |
| B. Email and password together, and the password saved again after the code | The attacker can sign in between the two steps                                                 |
| C. An Edge Function creates accounts with the server key                    | Repeats what Auth does, including its protection against abuse                                 |

### Registering

1. The customer enters only their email. The app calls `signInWithOtp`.
2. **The code field appears only after Auth accepted this request.** On an error the app asks for a new code. It never accepts a code that this page did not request, because only the request deletes an attacker's password.
3. The customer enters the code. `verifyOtp` returns a session that is kept in memory only, as with activation.
4. The customer enters their name and password. `updateUser` saves the password and ends every other session.
5. The app calls `complete_registration(new_full_name)`, moves the session to the app and continues at `/book/details`.

`complete_registration` uses the ID of the session, requires a confirmed email and an active account, and always writes the role `COUPLE`. It never changes an existing profile, so an Admin or invited customer keeps their role. It records the account as `ACTIVATED`. The Admin page shows "Registered on the website" when no invitation was sent.

**Without a profile, an account has no access.** The existing rules then refuse all reads and bookings, so an unfinished registration is harmless.

**Ended sessions must lose access at once.** Auth ends a session, but its access token stays valid in the database for up to an hour. `is_account_active` will also check that the session still exists, and `submit_booking_request` and `complete_registration` will use it. This also makes password recovery and deactivation take effect immediately.

**Why a code instead of a link.** On phones, a link opens in the browser inside the mail app, which does not have the chosen package. Email scanners cannot use up a code.

**Remaining risk:** someone who can read the customer's inbox can take the account, as with any email login. Keep `double_confirm_changes` on, so an email change needs both inboxes.

### Special cases

| Case                                                      | Result                                                                                                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The email already has an active account                   | The same page and answer, and the code works. The app then logs the customer in and does not ask for a new password. An Admin is asked to use the login page |
| Invited customer registers instead                        | Keeps the account and profile, chooses a password, and counts as activated                                                                                   |
| The page was closed before the end                        | Start again with the same email. Everything can be repeated safely                                                                                           |
| Password saved, but no profile                            | After login the app finds no profile and asks for the name                                                                                                   |
| An Admin invites an email that started but did not finish | `create-customer` returns `EMAIL_EXISTS`, and the customer is not in the list. The message tells the Admin to ask them to finish registering                 |
| Deactivated customer                                      | Refused, as today                                                                                                                                            |

### Password recovery

Built together with registration, at `/reset-password`: email, code, new password. It uses the same steps and code page. Saving the password ends the other sessions. It also helps older customers with the status `UNKNOWN`, who have no way back in today. The answer is the same whether or not the email exists.

### Settings

| Setting                        | Value                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `enable_confirmations`         | On. **Must be on before sign-up is switched on**                                                                                |
| `enable_signup`                | On last. It is also the emergency switch. While it is off, the page offers WhatsApp                                             |
| Email templates                | Confirmation, sign-in and recovery each show the code. All three are needed, because Auth picks one by the state of the account |
| Code length                    | 8 digits, as on staging. Texts never name a number                                                                              |
| CAPTCHA (Cloudflare Turnstile) | Required before public launch. Supabase then also asks for it at login and recovery, so those pages change too                  |
| Emails per hour                | [30 by default with custom SMTP](https://supabase.com/docs/guides/deployment/going-into-prod). Raise it before a promotion      |

Guests keep joining by name, without an account.

### Keeping the selection

The browser stores only the package ID, add-on IDs and quantities, in `localStorage` for 7 days. It never stores prices or personal details. It is deleted after sending and at logout. Each step loads the current offer again, removes what is no longer sold, and says so. Sending still compares the total with `reviewed_total_sen`, so `PRICE_CHANGED` protects the customer as today.

Login gets the marker `?continue=booking` instead of a return address, so it cannot be used to redirect people elsewhere.

## 4. Booking reference

Format: `VWD-<year booked>-<number>`, such as `VWD-2026-000123`.

```sql
booking_number bigint not null generated always as identity,
reference text not null unique generated always as (
    'VWD-' || extract(year from created_at at time zone 'Asia/Kuala_Lumpur')::integer::text
    || '-' || lpad(booking_number::text, greatest(6, length(booking_number::text)), '0')
) stored
```

- **Unique.** Both columns have a unique constraint. 20 simultaneous bookings got 20 different references.
- **Permanent.** PostgreSQL refuses to set either column. A trigger also refuses every change to `id`, `booking_number` and `created_at`, because the reference is calculated from the last two. This applies to the API, to all functions, and to updates in the SQL editor. Only someone who first removes the trigger could change them.
- **One running number that never restarts.** Restarting each year needs a locked counter and gives no benefit. Refused bookings leave gaps, which is normal.
- **The year is when it was booked,** not the wedding year. A wedding can move, and the reference may not.
- **More than 999,999 bookings** simply use more digits.
- **Existing bookings** are numbered in the order they were created, before the identity is switched on.
- **Never remove and re-create the columns after the release.** In the test, that gave existing bookings new numbers. The previous website works with the new database, so going back only means deploying the previous website.
- **It is not a key.** No function accepts a reference from a customer or visitor. Only the Admin search does. The number shows roughly how many bookings exist, which is a small and accepted disclosure.

`id` stays the internal identifier in links and functions. Events show the reference of their booking. An older event without a booking shows none. Count these on staging before the release.

**Keeping it apart from the payment reference:** customers will write the booking reference in their bank transfer, so an Admin could copy it into the payment field. The existing payment trigger will refuse anything shaped like `VWD-0000-000000` with `BOOKING_REFERENCE_GIVEN`. This covers bookings, upgrades and corrections.

## 5. Database changes

```text
cfg_package ----< trn_booking_request ----< trn_booking_addon >---- cfg_addon >---- cfg_addon_group
 + printed_        + booking_number           + group_id             + group_id       (new)
   invitations     + reference                                       + display_order
                        |
                        +---- mst_event ----< trn_event_purchase
                        |      + printed_invitations   (entitlements include it)
                        |
                        +----< trn_notification (new)
```

| Table                    | Change                                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `cfg_package`            | `printed_invitations integer not null default 0`, 0 or more. `storage_allocation_gb` stays, and is no longer internal |
| `trn_booking_request`    | `booking_number`, `reference`                                                                                         |
| `mst_event`              | `printed_invitations integer not null default 0`                                                                      |
| `cfg_addon_group` (new)  | `id`, `name` (unique), `description`, `display_order`, `created_at`                                                   |
| `cfg_addon`              | `group_id` (optional), `display_order`. Names become unique within a group, so two services can both have "Standard"  |
| `trn_booking_addon`      | `group_id`, a copy from when it was chosen. Unique with the booking                                                   |
| `trn_notification` (new) | See [emails](#9-email-notifications)                                                                                  |
| `cfg_business_setting`   | `notifications_enabled`, off by default                                                                               |

All new tables have Row Level Security and no access by default. Admins manage groups under the same policy as add-ons, and every change is recorded.

**Do not add changing columns to `trn_booking_request`.** `booking_version` hashes the whole row except its status. A column such as "email sent at" would make an Admin's approval fail with `REQUEST_CHANGED`. This is why notifications have their own table. The one exception is `approved_total_sen`, the total an Admin last approved: part 2 adds it and leaves it out of the version.

## 6. Service options and prices

### Approaches

| Approach                                                | Trade-off                                                                              |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **A. Each option is an add-on in a group. Recommended** | Prices, quantities, corrections, totals and history keep working unchanged             |
| B. A separate table of options below each add-on        | Cleaner on paper, but every booking line, function and screen has to handle both kinds |
| C. Options as JSON on the add-on                        | The database cannot check prices or refer to one option                                |

- **A group means "pick one".** "Ice cream booth" has four options with their own prices. The customer picks one or none.
- **An add-on without a group** works as today: a tick box, or a quantity up to its maximum. This covers extra printed cards, which are sold per piece, and acrylic QR stands.
- **The database refuses two options of one group** through the unique key, and returns `ADDON_OPTION_CONFLICT`. Older bookings have no group on their lines, so grouping existing add-ons later never invalidates them.
- **The agreed name includes the group,** such as "Ice cream booth: 200 servings". It is copied into the existing `addon_name`, so WhatsApp, history and emails need no change.
- **Servings are part of the option name.** They are never compared with the estimated attendance.
- **An option has a maximum quantity of 1,** because the option itself is the choice.
- **A group has no status.** It appears while at least one option is on sale.

There is no rule for conflicts between different services, because no example exists. An Admin checks these before approving.

## 7. Preserving history and entitlements

| Record                                   | Rule                                                                                                                                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agreed package                           | `package_snapshot` copies the whole package row, so it includes printed invitations automatically                                                                                       |
| **Open bookings from before the change** | Their snapshot has no such value and reads as `null`. `confirm_booking_payment` must treat it as 0, or **confirming their payment fails**. Tested in the local database                 |
| Sold events                              | Get 0, because no printed cards were promised. Their purchases are not changed                                                                                                          |
| New events                               | The number is copied to the event and to the entitlements of the purchase                                                                                                               |
| Upgrades                                 | The higher number counts, as with storage: 20 to 50 means 50 in total, not 70. An Admin handles cards that were already delivered. It also counts in the check for `NOTHING_TO_UPGRADE` |
| Add-ons                                  | Name, price and quantity are already copies                                                                                                                                             |
| References                               | Stay the same through every status                                                                                                                                                      |

Photo quality stays the same in all packages. There are no limits per guest.

### Showing storage

Storage is one shared space with a limit per event. Customers see what they buy:

| Place                                  | Shows                                                      | Part |
| -------------------------------------- | ---------------------------------------------------------- | ---- |
| Package cards on the homepage          | The wedding experience, without storage as a selling point | 2    |
| Detailed comparison and booking review | The limit, such as "5 GB of photo storage"                 | 2    |
| Couple portal                          | Used, remaining and the limit of the event                 | 6    |
| Admin portal                           | Actual usage of each event and in total                    | 6    |

"Fair use" never replaces the number. Guests still see only that the album is full. `internal_note` stays private, so couples read their usage through a function for their own event and get no access to `cfg_event_storage`. Usage is counted as in the upload check, so both always agree.

## 8. API, functions and frontend

**The changes only add to the current contracts.** The database can be released before the website, and the current website keeps working in between. Group options only after the new website is live, because the old one does not show group names.

| Function                                                                               | Change                                                                          |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `complete_registration`                                                                | New                                                                             |
| `submit_booking_request`                                                               | Requires a verified email and a session that still exists. Still returns the ID |
| `correct_request_package`, `correct_booking_addons`, `approve_booking_request`         | Approval again after a changed total                                            |
| `get_own_event_storage`                                                                | New. Usage and limit for the couple                                             |
| `list_booking_requests`                                                                | Optional `reference_search`, which finds any part of a reference                |
| `get_booking_request`, `list_own_bookings`, `get_event`, `list_events`                 | Return the reference and printed invitations                                    |
| `list_public_packages`                                                                 | Returns printed invitations and the storage limit                               |
| `list_public_addons`                                                                   | Returns the group and order                                                     |
| `set_booking_addons`                                                                   | Group name, and one option per group                                            |
| `confirm_booking_payment`, `upgrade_event`, `event_entitlements`, `list_event_history` | Printed invitations                                                             |
| `refuse_repeated_payment`                                                              | Refuses a booking reference                                                     |

The verified email is checked again when sending, because resending an invitation can make an email unverified while an old session is still valid. There is **no limit on open bookings.** A verified email, CAPTCHA and deactivation protect against abuse. If spam appears, propose a limit then, with its effect on customers.

**Edge Functions:** `create-customer` gets a clearer message. `send-notifications` is new. The others do not change.

| Frontend area                    | Work                                                                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/booking-journey` (new) | Four steps, the saved selection, and a summary with the total. Reuses `PackageChoice`, `AddonChoice`, `WeddingDetailsFields` and `BookingTotal` |
| `features/auth`                  | Register, code and reset pages. Password rules move from the activation page to one shared file                                                 |
| `AuthService`                    | Register, verify, resend, recover, and a state for "no profile yet". The demo version needs the same                                            |
| Homepage                         | "Choose this package" next to the WhatsApp link                                                                                                 |
| Admin                            | Printed invitations, add-on groups, search, and the reference on bookings and events                                                            |
| WhatsApp messages                | `Booking: VWD-…` as the first detail, in both directions                                                                                        |

The booking is saved before WhatsApp is offered, as today. The review page shows the package, printed invitations, each add-on with its quantity, and the total. The estimated total stays a display value.

## 9. Email notifications

**Account emails** (code, recovery, invitation) are sent by Supabase Auth through the chosen provider.

**Booking emails** need their own sender:

| Approach                                                    | Trade-off                                                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| The browser asks for the email after saving                 | Lost when the page closes, and can be abused                                                        |
| A database trigger calls the sender directly                | A failed call is lost                                                                               |
| **A queue in the database, sent every minute. Recommended** | Saved together with the booking change, and retried. The cleanup job needs the same scheduler later |

- `trn_notification` holds the booking, kind, content, status, attempts and time. `submit_booking_request`, `approve_booking_request` and `confirm_booking_payment` add a row in the same transaction. A failed email never blocks a booking.
- `pg_cron` calls `send-notifications` with a secret. It takes waiting rows with a lock, tries 5 times, and passes the row ID to the provider so a retry is not sent twice.
- **While `notifications_enabled` is off, no rows are added.** Switching it on never sends old messages.
- Values are escaped, because customers type some of them. Logs never contain addresses.
- The booking designs get a reference line. They contain no bank details, payment QR codes or deadlines. The third one already says that the event is a private draft.
- Bookings that an Admin records are approved at once, so only the approval email is sent.

**After a changed total,** approving again queues a new approval email with the revised amount and the earlier one.

**Provider:** Resend is suggested. It works for both kinds of email, and its [free plan](https://resend.com/pricing) is reported as 3,000 emails a month and 100 a day. Check this before deciding. It needs DNS records on a subdomain such as `mail.duadara.com`, with link tracking switched off.

## 10. Implementation plan

Each part is a separate release with its own plan, approval and migration tests.

| Part                  | Contents                                                                    | Status                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Checkpoint         | Tag `stage-1-core-accepted`                                                 | Preserved                                                                                                                                          |
| 1. Booking references | Reference, existing bookings, search, displays, WhatsApp, payment check     | Accepted on staging, release `f6f78ff`. [Plan](../plans/2026-12-27-booking-references.md)                                                          |
| 2. Catalogue          | Printed invitations, service options, visible storage limit, changed totals | Accepted on staging, release `6c3cf2e`, with P5 to P9 checked by automated tests only. [Plan](../plans/2026-12-27-packages-and-service-options.md) |
| 3. Accounts           | Registration and recovery together                                          | [Plan ready for review](../plans/2026-12-27-customer-accounts.md). Security review before building                                                 |
| 4. Journey            | `/book`, from homepage to WhatsApp                                          | Needs parts 1 to 3 and the prototype                                                                                                               |
| 5. Booking emails     | Queue and sender, switched off                                              | Deferred until approved                                                                                                                            |
| 6. Stage 2 readiness  | Downloads, media cleanup, storage usage for couples and Admins, phone tests | Pending                                                                                                                                            |

**Order that must not change:** downloads before any customer can reach the end of their retention, and cleanup before the first retention and 7-day grace period ends. If weddings are sold before part 6 is done, part 6 moves ahead of parts 4 and 5. **Before public registration in production:** CAPTCHA, the email provider, a privacy notice, and the sender domain.

## 11. Acceptance tests

**References**

- Two bookings at the same moment get different references.
- A customer, an Admin and the server key cannot set or change one. The database owner cannot change the number, creation time or ID either.
- It stays the same after approval, correction, payment, cancellation and withdrawal.
- Existing bookings are numbered by creation date. New ones continue after them.
- A customer who knows another reference cannot read that booking.
- A booking reference is refused as a payment reference, also in a correction or upgrade.

**Accounts**

- Registering ends as `COUPLE`, also when the request contains `role: ADMIN`.
- `complete_registration` is refused without a verified email, and never changes an Admin or an existing customer.
- A person without a finished registration cannot read or send a booking.
- **Every scenario in [what was tested](#what-was-tested) passes against the version that staging uses.**
- The page accepts no code before its own request succeeded.
- An access token of an ended session is refused by the database at once.
- A registered and an unknown email give the same answer, for registration and recovery.
- Expired, wrong and used codes are refused. Recovery ends other sessions.
- Invitation, activation, resending, deactivation and deletion still pass.
- Guests still join without an account.

**Catalogue and bookings**

- Two options of one group are refused, also when sent directly to the API.
- Changing or removing an option, price or printed quantity does not change existing bookings or events.
- **A booking made before the migration can be approved and paid afterwards.**
- An upgrade from 20 to 50 cards gives 50.
- The selection survives registration, login and a reload. A changed price must be reviewed again.
- **A changed total removes the approval.** Payment is refused until an Admin approves again and confirms that the customer knows.
- The storage limit shown to customers equals the enforced one. A booking can be sent without add-ons.
- The booking is visible to Admins when the customer never opens WhatsApp.

**Emails**

- Nothing is queued while they are switched off.
- A provider failure does not affect the booking, and a retry sends one email.
- Names containing HTML appear as text.

**By hand:** the whole journey on a real iPhone and Android phone, including switching to the mail app for the code and back, plus keyboard use and small screens.

One existing test expects sign-up to be refused (`supabase/tests/profiles.integration.test.mjs`). It will change to expect an unverified account without access.

## 12. Decisions

### Decided on 27 December 2026

| Question                             | Decision                                                                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Year in the reference                | The year of booking in Malaysian time, with one sequence that never restarts                                                    |
| Storage limits                       | Visible in package details and the Couple portal, with actual usage. Not the main selling point, and not replaced by "fair use" |
| Upgrade from 20 to 50 cards          | 50 in total. An Admin handles cards already delivered                                                                           |
| Extra printed cards                  | Sold per piece. The price waits for the supplier                                                                                |
| Order of steps                       | Package and add-ons, then account, then wedding details                                                                         |
| Registration                         | A code by email, together with password recovery                                                                                |
| Printing design and delivery         | An Admin arranges them on WhatsApp                                                                                              |
| Payment instructions                 | WhatsApp only                                                                                                                   |
| Unpaid bookings                      | Do not expire for now                                                                                                           |
| Names, prices, quantities, retention | Stay configurable until the client confirms them                                                                                |
| Limit on open bookings               | None                                                                                                                            |
| Changed total after approval         | The approval ends. An Admin tells the customer, confirms that, and approves again. Both totals stay in the history              |
| Booking emails                       | Off until approved separately                                                                                                   |

This replaces the rule in `PROJECT_CONTEXT.md` that storage is never shown to customers. Part 2 updates that document.

### Still open

| Question                                                                              | Recommendation                   | Needed for        |
| ------------------------------------------------------------------------------------- | -------------------------------- | ----------------- |
| Upload days per package. They must be fewer than the retention days                   | Client confirms                  | Selling           |
| Email provider, sender address, and access to the DNS of `duadara.com`                | Resend, on a subdomain           | Part 3 on staging |
| Where is the approved prototype?                                                      | Add it to `design/`              | Part 4            |
| Malay, English or both for registration and booking?                                  | Both for public pages            | Part 4            |
| How does an Admin learn about a booking when the customer does not write on WhatsApp? | An email to the business address | Part 5            |
| Who writes and approves the privacy notice?                                           | Client                           | Public launch     |

## Evidence and limits

- Read: the current migrations, Edge Functions, booking, add-on, package and sign-in code, tests, design files, and the project documents.
- Tested on a copy of the local database structure, without its data: the complete migration of part 1, numbering, refused changes, search, the payment check, 20 simultaneous bookings, and undoing it.
- Tested on temporary tables: the missing value in old package snapshots.
- Tested on Supabase Auth v2.200.0: the scenarios in section 3. **The hosted version can differ,** so they run again on staging before registration is switched on.
- Not tested yet: the session check in `is_account_active`, and the pages.
- Not run: the application test suites, because no code changed. The hosted project was not opened.
