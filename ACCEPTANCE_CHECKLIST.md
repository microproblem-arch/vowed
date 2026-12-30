# Acceptance checklist: from booking to event

For the person who tests Stage 1 on staging, https://vowed-staging.pages.dev. No technical knowledge is needed. Do the parts in order, because each one uses the result of the previous part. It takes about an hour.

**The core workflow is accepted, on 27 December 2026.** The project owner reported these results from staging. Steps without a result are [still to verify](#still-to-verify).

Write **Pass**, **Partial** or **Fail** for every step. **Partial** means that only the part described was confirmed. For a failure, note the step number, the time, the device, and what you saw, with a screenshot. Hide private details in screenshots.

## Before you start

- [ ] The developer confirms that the release is on staging, and gives you an Admin login.
- [ ] You have an email address for a test customer that has no Vowed account, and can open its inbox.
- [ ] You have a computer for the Admin, and an iPhone (Safari) and an Android phone (Chrome) for the customer and guests.
- [ ] Use invented names and wedding details. **Do not transfer money.** Payments are only recorded.

## 1. Prepare the business settings (Admin, computer)

| #   | Do this                                                                                        | Expected                                                                                      | Result         |
| --- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------- |
| 1.1 | Log in as the Admin                                                                            | **Bookings** opens. The menu has no Dashboard or Storage monitoring                           |                |
| 1.2 | Open **Settings** and enter the WhatsApp number                                                | "WhatsApp number saved."                                                                      |                |
| 1.3 | Under **Invitation publishing**, make sure that it is **On**                                   | "Couples can publish their invitations."                                                      | Pass: it is on |
| 1.4 | Create an active package, "Test package", for RM 79, with camera, gallery and wishes           | It is in the package list. Videos cannot be chosen. QR code and downloads are always included |                |
| 1.5 | Create two active add-ons: "Test cards", RM 2, maximum 50, and "Test booth", RM 450, maximum 1 | Both are in the add-on list                                                                   |                |

## 2. The website (visitor, phone)

| #   | Do this                                        | Expected                                                                   | Result |
| --- | ---------------------------------------------- | -------------------------------------------------------------------------- | ------ |
| 2.1 | Open the homepage without logging in           | It shows the test package and add-ons with the right prices                |        |
| 2.2 | Switch between Bahasa Melayu and English       | Everything is readable in both. Nothing promises videos or downloads       |        |
| 2.3 | Tap the WhatsApp button of the package         | WhatsApp opens a chat with the business number, with the package filled in |        |
| 2.4 | Open `/admin` and `/couple` without logging in | Both ask you to log in                                                     |        |

## 3. The customer account (Admin, then customer on a phone)

The email provider is not chosen yet. Staging sends from a temporary Gmail account, so this part can be tested, except for the final sender in 3.2 and whether emails from it reach the inbox instead of spam. Repeat 3.1 and 3.2 once the provider is set up. If no email arrives, note 3.2 to 3.6 as **Not tested**, and continue from part 4 with an existing customer account.

| #   | Do this                                                                | Expected                                                                                                | Result                                                                            |
| --- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 3.1 | Admin: create the customer with the test email address                 | The status is **Invitation sent**                                                                       | Pass                                                                              |
| 3.2 | Customer: open the email and its link                                  | "Set your password" opens. Note the sender and whether it was in spam                                   | Partial: the branded email arrived and its link worked. Sender and spam not noted |
| 3.3 | Try the passwords `short1`, `0123456789` and `onlyletters`             | Each is refused, with the reason                                                                        |                                                                                   |
| 3.4 | Choose a password of at least 10 characters with a letter and a number | The Couple portal opens, without events                                                                 | Pass                                                                              |
| 3.5 | Log out, then log in with the new password                             | The Couple portal opens                                                                                 |                                                                                   |
| 3.6 | Log out, open the link in the email again, and enter another password  | "This link cannot be used" appears after you press **Activate account**. The first password still works |                                                                                   |
| 3.7 | Log in as someone who had an account before this release               | The old password still works, also when it is shorter than 10 characters                                |                                                                                   |

## 4. The booking (customer, phone)

| #   | Do this                                                                        | Expected                                                            | Result                                        |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- | --------------------------------------------- |
| 4.1 | Start a booking. Choose the test package, 20 cards and 1 booth                 | The total is **RM 569**                                             |                                               |
| 4.2 | Enter 51 cards                                                                 | Refused: from 0 to 50                                               |                                               |
| 4.3 | Set 20 cards again, complete the wedding details and phone number, and send it | The booking is listed as **Waiting for approval**, with RM 569      | Partial: booked and approved, without add-ons |
| 4.4 | Tap the WhatsApp link of the booking                                           | WhatsApp opens with the booking details filled in. Send the message |                                               |
| 4.5 | Send a second booking and withdraw it                                          | It shows as withdrawn. The first one is unchanged                   |                                               |

## 5. Approval and payment (Admin, computer)

| #   | Do this                                                                       | Expected                                                         | Result                                       |
| --- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| 5.1 | Open the booking                                                              | Package, add-ons, phone number and total match part 4            |                                              |
| 5.2 | Correct the add-ons to 30 cards                                               | The total becomes **RM 589**                                     |                                              |
| 5.3 | Approve the booking                                                           | It waits for payment. The customer sees the new total            | Partial: approved, without a corrected total |
| 5.4 | Open the chat with the customer                                               | WhatsApp opens with the customer's number                        |                                              |
| 5.5 | Confirm a payment of RM 79                                                    | Refused: it must be exactly RM 589                               |                                              |
| 5.6 | Confirm RM 589 with the reference `TEST-001`                                  | "The event was created."                                         | Pass, with RM 60 and no add-ons              |
| 5.7 | Open the event                                                                | It shows the purchase, the add-ons to deliver, and the deadlines |                                              |
| 5.8 | Record another booking for the customer, and confirm it with `TEST-001` again | Refused: this payment is already recorded                        |                                              |
| 5.9 | Change the price of the test package                                          | The booked event and its purchase keep RM 589                    |                                              |

## 6. Setting up and publishing the event (customer, phone)

| #   | Do this                                                                     | Expected                                                                                                               | Result                                          |
| --- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 6.1 | Open the Couple portal                                                      | The booking is **Booked**, and the event is ready to set up                                                            | Pass                                            |
| 6.2 | Admin: pause publishing at **Settings**                                     | "Publishing is paused."                                                                                                |                                                 |
| 6.3 | Enter the names, time and venue. Choose a theme and write a welcome message | The preview shows them, and they are saved. "Publishing is temporarily unavailable" is shown, without a Publish button | Partial: event set up. The pause was not tested |
| 6.4 | Admin: turn publishing on. Customer: reload and publish                     | The invitation link and a QR code appear                                                                               | Pass: published, with a QR code                 |
| 6.5 | Admin: pause publishing again, then open the invitation link                | The published invitation still works. Turn publishing on again afterwards                                              |                                                 |

## 7. The guests (iPhone and Android)

| #   | Do this                                                         | Expected                                                                                                                      | Result                                                                                 |
| --- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 7.1 | Scan the QR code from another screen                            | The invitation opens without an app or account                                                                                | Pass on iPhone. **Android open**                                                       |
| 7.2 | Open the link inside WhatsApp                                   | It also works there                                                                                                           |                                                                                        |
| 7.3 | Join with a name and send a wish                                | The wish is accepted                                                                                                          | Pass: two wishes. **Android open**                                                     |
| 7.4 | Take a photo, and choose one from the gallery                   | Both upload, the right way up                                                                                                 | Partial: camera and gallery photos uploaded. Orientation not noted. **Android open**   |
| 7.5 | Customer: open **Guest album** and **Guest wishes**             | The photos and the wish are there, under the right guest                                                                      | Pass, with photos of one guest                                                         |
| 7.6 | Customer: switch photos off in **Guest sharing**. Guest: reload | The guest can no longer add photos                                                                                            |                                                                                        |
| 7.7 | Customer: change the welcome message                            | The same link shows the new text                                                                                              |                                                                                        |
| 7.8 | Choose more than 30 photos, upload them, then choose the rest   | 30 are added each time, and the page says how many were not. The next batches upload too, because 30 is not a limit per guest | Partial: 75 chosen, 30 uploaded. The next batch and the message are not tested by hand |

## 8. Corrections and cancelling (Admin, computer)

| #   | Do this                                                                                                            | Expected                                                                                                                                                    | Result                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8.1 | Move the wedding date by a week, with a reason                                                                     | The new date is shown, with the same link and payment. Nothing was booked or paid again                                                                     |                                                                                                                                                           |
| 8.2 | Correct the payment reference of the event, with a reason                                                          | The history shows who changed it, when, and why                                                                                                             |                                                                                                                                                           |
| 8.3 | Decline an unpaid booking, with a reason                                                                           | The customer sees that it was declined                                                                                                                      |                                                                                                                                                           |
| 8.4 | Customer: open **Bookings and payment**                                                                            | It says to contact Dua Dara on WhatsApp to move, cancel or ask about a refund, and that cancelling does not refund automatically. There is no cancel button |                                                                                                                                                           |
| 8.5 | Cancel the event without a reason, then with one                                                                   | It needs a reason. Then guests see that the invitation is not available, and the payment is still shown, unchanged                                          | Partial: cancelled, guests see the unavailable message, and the Couple portal shows Cancelled. Cancelling without a reason and the payment were not noted |
| 8.6 | Record a new booking for the same customer and total. Confirm it with the payment reference of the cancelled event | Refused: the payment cannot be used again                                                                                                                   | **Open**                                                                                                                                                  |
| 8.7 | Confirm it with the reference `TEST-002` and the full total                                                        | "The event was created."                                                                                                                                    | **Open**                                                                                                                                                  |
| 8.8 | Deactivate the customer, try to log in, then reactivate the customer                                               | Login is refused, then works again                                                                                                                          |                                                                                                                                                           |

In 8.6, use the corrected reference from 8.2. The rules are in [cancellations and refunds](PROJECT_CONTEXT.md#cancellations-and-refunds).

## Still to verify

These are required before production, in this order. The first two were asked for explicitly.

| #   | What                                                                                       | Steps                                    | Needed first                                                                                                     |
| --- | ------------------------------------------------------------------------------------------ | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | **Android phone (Chrome)**: the whole guest part, with camera, gallery and several batches | 7.1 to 7.8                               | A published event. Staging has none: the only published one was cancelled. Publish the other event, or a new one |
| 2   | **A payment of a cancelled event is refused on staging**, and a new payment is accepted    | 8.6, 8.7, 5.8                            | The cancelled event on staging, its payment reference, and a new booking for the same customer and total         |
| 3   | The WhatsApp number and every WhatsApp link                                                | 1.2, 2.3, 4.4, 5.4                       | No number is saved on staging yet                                                                                |
| 4   | Add-ons: totals, maximum, correction, exact payment and agreed prices                      | 1.5, 4.1 to 4.3, 5.1, 5.2, 5.5, 5.7, 5.9 | No add-ons exist on staging yet                                                                                  |
| 5   | Pausing and allowing publishing                                                            | 6.2, 6.3, 6.5                            | An unpublished event. Do this before publishing the event for row 1                                              |
| 6   | Weak passwords, logging in again, a used link, old passwords, deactivation                 | 3.3, 3.5 to 3.7, 8.8                     | A new customer for 3.3 and 3.6                                                                                   |
| 7   | Withdraw, decline, move the date, correct a payment reference, cancel without a reason     | 4.5, 8.1 to 8.5                          | An unpaid booking and an active event                                                                            |
| 8   | Guest sharing switch, later text changes, the link inside WhatsApp, more than one guest    | 7.2, 7.5 to 7.7                          | A published event                                                                                                |
| 9   | Homepage in both languages, start page and protected pages                                 | 1.1, 1.4, 2.1, 2.2, 2.4                  |                                                                                                                  |
| 10  | Final sender of the invitation email, and spam                                             | 3.1, 3.2                                 | The email provider, which is still an open decision                                                              |

Payment reuse passed on staging in a database test that was undone afterwards. It still needs this check in the app.

## Booking references

**Accepted on 27 December 2026.** The project owner did all steps by hand on staging, release `f6f78ff`, and all passed.

| #   | Do this                                                                                                 | Expected                                                                       | Result |
| --- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------ |
| R1  | Open a booking from before the release, as the Admin and as the customer                                | Both show the same reference                                                   | Pass   |
| R2  | Send a new booking as the customer                                                                      | Its reference appears at once                                                  | Pass   |
| R3  | Press **Continue on WhatsApp** on a real phone                                                          | The message contains the reference. Nothing is sent by itself                  | Pass   |
| R4  | Send another booking without opening WhatsApp                                                           | The Admin still finds it on **Bookings**                                       | Pass   |
| R5  | Search as the Admin with the whole reference, in lower case, with spaces, and with only the last digits | The booking is found, also when it is cancelled or paid                        | Pass   |
| R6  | Enter the booking reference as the payment reference                                                    | Refused with an explanation. The form keeps its values                         | Pass   |
| R7  | Confirm the payment with the bank's reference                                                           | The event shows the booking reference. Its purchase shows the bank's reference | Pass   |
| R8  | Look at the pages on a small phone, and use them with only a keyboard                                   | Everything is readable and can be reached                                      | Pass   |

## Packages and service options

**Accepted by the project owner on 27 December 2026, on staging release `6c3cf2e`. P5 to P9 were checked by automated tests only, not by hand on staging.** The staging history has no record of them, and `VWD-2026-000003` still waits for approval. Staging has the service "TEST Ice cream booth" with three options, and the add-on "TEST Extra printed card". Use test packages and services, because the client has not confirmed names, prices or quantities.

| #   | Do this                                                                                       | Expected                                                                                                                                                       | Result                                                    |
| --- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| P1  | Create a package with 20 printed invitations and open the homepage                            | The card shows them. **Compare packages** also shows the storage limit                                                                                         | Pass, with 60                                             |
| P2  | Create a service with three options, then an add-on for each. Book as the customer            | The customer can choose one option or **None**                                                                                                                 | Pass, with two options                                    |
| P3  | Send a booking with an option and extra printed cards                                         | The customer, the Admin and the WhatsApp message show the full name, quantity and price                                                                        | Pass                                                      |
| P4  | Change the price and printed invitations of that package                                      | The booking keeps what was agreed                                                                                                                              | Pass for printed invitations. Price: automated tests only |
| P5  | Change the add-ons of an approved booking to another total                                    | It needs approval again, and the payment form is gone                                                                                                          | Automated tests only                                      |
| P6  | Approve it without and with the confirmation that you told the customer                       | Refused without it. The customer sees both totals before. The history of the booking and event shows who told the customer, when, what changed and both totals | Automated tests only                                      |
| P7  | Replace an option of an approved booking with one at the same price, then confirm the payment | It stays approved. The payment is refused until you confirm that you told the customer                                                                         | Automated tests only                                      |
| P8  | Approve and pay a booking from before the release                                             | It works, at the agreed price and with no printed invitations                                                                                                  | Automated tests only                                      |
| P9  | Upgrade an event from 20 to 50 printed invitations                                            | It has 50                                                                                                                                                      | Automated tests only                                      |
| P10 | Compare existing bookings, references and events with those from before the release           | Nothing changed                                                                                                                                                | Pass                                                      |

## Ended sessions and Admin access

**Accepted by the project owner on 30 December 2026. Released to staging on 27 December.** The staging records confirm E2 to E9. E1 leaves no record.

**What E7 covers:** a new customer was created and invited on 28 December, after the release, and Auth accepted the email. That first link was not used. On 30 December the invitation was sent again, and the customer activated the account with the **resent** link. So creating, inviting, resending and activating are recorded, but not an activation with a first invitation.

**Open question:** 20 seconds after activating, the customer's session ended. The hosted logs show that the same Android phone sent a logout request. The released app sends one only for **Log out** and for **Log out and continue** on the activation page. The project owner did not log out on purpose, so this stays open. The next release has no **Log out and continue** any more: opening an invitation again keeps the login. See the [defect](#defect-logged-out).

E6 found the [missing photo frame](#defect-photo-frame), which is a separate defect.

| #   | Do this                                                                                                     | Expected                                                                                                                     | Result                                                  |
| --- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| E1  | Open the Admin portal in a browser where you were already logged in                                         | Bookings, events and customers open without a new login                                                                      | Pass, reported. Leaves no record                        |
| E2  | Log out, and log in again with the password                                                                 | The Admin portal opens                                                                                                       | Pass                                                    |
| E3  | Open a booking and its history, then save a small change, such as a package description, and change it back | It is saved both times                                                                                                       | Pass. The description was not changed back              |
| E4  | Log in as a customer                                                                                        | They see their own bookings and event, and nothing of the Admin portal                                                       | Pass                                                    |
| E5  | Send a booking as the test customer, then withdraw it                                                       | It is sent and withdrawn. It uses up one booking reference                                                                   | Pass                                                    |
| E6  | Open a published invitation on a phone without logging in, join, and send a photo and a wish                | It works as before, and the customer sees both                                                                               | Pass, except for the [photo frame](#defect-photo-frame) |
| E7  | Invite a new customer with an email address of your own                                                     | The email arrives, and the activation link works                                                                             | Pass on 30 December, with a resent invitation           |
| E8  | Deactivate that customer while they are logged in on another device, and reload their page there            | They no longer see any bookings. The page may look empty instead of asking for a login. That message comes with a later task | Pass                                                    |
| E9  | Compare the existing bookings, references and events with those from before                                 | Nothing changed                                                                                                              | Pass                                                    |

<a id="defect-photo-frame"></a>

### Defect: the frame is missing from camera photos

**Found by the project owner in E6 on 27 December 2026. Fixed, and released to staging on 28 December from commit `3c1f6f4`. Not accepted yet.** A guest chose a style with a frame, but the saved photo only had its colours.

It is older than the release above. The first camera page of 17 December did not save the frame either, and it was listed as an open decision. The frame was only drawn over the camera view, so it was lost when the photo was taken. On short screens, the preview also cut off the bottom of the frame.

Only the website changed. Photos that were taken before the release stay without a frame, so take new ones. Close any open Vowed tabs first. Check it on an **iPhone in Safari** and an **Android phone in Chrome**:

| #   | Do this                                                 | Expected                                                                          | Result |
| --- | ------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ |
| F1  | Take and upload a photo with Signature                  | The whole frame, with both names and the date, is in the preview and in the photo |        |
| F2  | Repeat it with each other style                         | Each photo matches its preview                                                    |        |
| F3  | Take a photo with Original                              | It has no frame                                                                   |        |
| F4  | Take a photo with the front camera, and one at 2×       | The names are readable, not mirrored, and the picture matches the preview         |        |
| F5  | Upload an upright and a sideways photo from the gallery | Both are the right way up, without a frame                                        |        |
| F6  | Customer: open the guest album, then a photo            | The small and the large picture show the same photo with its frame                |        |

<a id="defect-logged-out"></a>

### Defect: logged out when switching between two windows

**Reported by the project owner on 30 December 2026. Fixed locally, not released to staging yet.** Switching between two browser windows with different accounts sometimes shows the login page.

**Cause 1, seen on staging: both windows used one browser profile.** Windows and tabs of one profile, also two private windows, share one login. When the second account logs in, the first window changes to that account, finds the wrong role, and shows the login page. On 30 December at 01:54, each login on Windows made two windows load the same account. The message does not explain this.

**Cause 3, found while testing the fix:** with one shared profile, the first window sometimes asked for the new account's profile with the token of the old account. It found nothing and reported that access was denied. This happened in 19 of 48 account changes under load, and in none of 48 after the fix.

**Cause 2, reproduced locally only: a connection problem.** When a window becomes visible again, the app loads the profile again. If that fails, for about 7 seconds without a connection or at once with some server errors, it shows the login page, although the session is still valid.

Tested locally in Edge with two independent browser contexts, an Admin and a customer:

| Case                                                                                  | Result                                              |
| ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 20 switches, then a reload of both                                                    | Both stay logged in                                 |
| Customer activates a resent invitation, then 10 switches                              | The Admin and the new customer stay logged in       |
| Access token expired while the window was hidden                                      | Refreshed, stays logged in                          |
| One failed request when coming back                                                   | Repeated by itself, stays logged in                 |
| No connection for more than 7 seconds, or a server error 500 or 401, when coming back | **Login page, although the session is still valid** |
| Two windows of **one** profile, second account logs in                                | **The first window shows the login page**           |

The table shows the version before the fix. The database checks from the ended sessions release are not the cause, and are unchanged. **Until the fix is on staging,** use two different browsers or two browser profiles for two accounts.

**After the fix**, tested locally in Edge with the real Auth service. Steps L1 to L6 are for the project owner after the release:

| #   | Do this                                                                              | Expected                                                                                   | Local | Staging |
| --- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ----- | ------- |
| L1  | Log in as Admin and as a customer in two different browsers, and switch 20 times     | Both stay logged in                                                                        | Pass  |         |
| L2  | Log in as Admin, then as a customer in a second tab of the same browser              | The first tab says that another account is logged in. The customer stays logged in         | Pass  |         |
| L3  | Turn off the connection for 20 seconds in a portal, switch away and back             | **Connection problem** with **Try again**. With the connection back, the same page returns | Pass  |         |
| L4  | Open an activation link again after activating                                       | **You are already logged in**, with a link to the portal. Nobody is logged out             | Pass  |         |
| L5  | Deactivate a customer who is logged in elsewhere, and open another page there        | The login page                                                                             | Pass  |         |
| L6  | On a phone, open **Menu** and tap **Log out**, then **Stay logged in**, then log out | **Log out** is at the end of the menu, and asks first                                      | Pass  |         |

## Registration and codes

For the project owner, on staging. **Not started:** the [release](DEPLOYMENT_READINESS.md#registration-and-codes-release-planned) waits for approval. The column **Local** shows what was tested on the developer's computer in Edge, at phone and computer size. Use email addresses that you own.

**First round, with sign-up off.** Do [L1 to L6](#defect-logged-out) too.

| #   | Do this                                                                 | Expected                                                                                          | Local | Staging |
| --- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----- | ------- |
| A6  | Reset a customer's password while they are logged in on a second device | The second device loses access at the next page                                                   | Pass  |         |
| A7  | Reset the Admin password                                                | It asks to log in, and then the Admin portal works                                                | Pass  |         |
| A8  | Invite a new customer and activate the account from the email           | It works as before, without a security check                                                      | Pass  |         |
| A9  | Join an event as a guest, and send a photo and a wish                   | No account and no security check                                                                  | Pass  |         |
| A10 | Open **/register** while sign-up is off                                 | It says that registration is not open yet, and offers WhatsApp. Login, codes and reset still work | Pass  |         |
| A11 | Log in as a customer with **Email me a code**                           | The code arrives, and the Couple portal opens                                                     | Pass  |         |
| A12 | Log in as Admin with **Email me a code**                                | No Admin portal. It asks for the password                                                         | Pass  |         |
| A13 | Invite a customer, ignore the link, and use **Email me a code** instead | The customer chooses a password, and the account is active                                        | Pass  |         |
| A14 | Log in with a wrong password, then with the right one                   | The second try works. A box to tick may appear                                                    | Pass  |         |

**Second round, with sign-up on.** It needs separate approval. Switch sign-up off again afterwards.

| #   | Do this                                                                               | Expected                                              | Local | Staging |
| --- | ------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----- | ------- |
| A1  | Register with a new email on a phone, switching to the mail app for the code          | The booking form opens, and a booking can be sent     | Pass  |         |
| A2  | As Admin, open that customer, then approve the booking and record an invented payment | "Registered on the website", and the event is created | Pass  |         |
| A3  | Enter a wrong code, then ask for a new one and use the old one                        | Both are refused. The newest works                    | Pass  |         |
| A4  | Close the page after the code, then register again with the same email                | It can be finished                                    | Pass  |         |
| A5  | Register with the email of an existing customer                                       | The same account, with the same bookings              | Pass  |         |

Switching between apps on a real phone (A1) cannot be tested on a computer. Real phones and Safari were not tested.

## After the test

- [ ] Deactivate the test package and add-ons, so that nobody books them.
- [ ] Give the results to the developer.

**Not part of this test,** because it is not built yet: password recovery, album downloads, videos, storage warnings and the redesigned guest pages. Refunds are handled outside Vowed.

| Tested by     | Date             | Devices                                              | Result: accepted / not accepted                      |
| ------------- | ---------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| Project owner | 27 December 2026 | iPhone for the QR code. Other devices were not noted | **Core workflow accepted.** Remaining steps are open |
|               |                  |                                                      |                                                      |
