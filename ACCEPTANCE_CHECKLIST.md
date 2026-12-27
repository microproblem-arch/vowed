# Acceptance checklist: from booking to event

For the person who tests Stage 1 on staging, https://vowed-staging.pages.dev. No technical knowledge is needed. Do the parts in order, because each one uses the result of the previous part. It takes about an hour.

Write **Pass** or **Fail** for every step. For a failure, note the step number, the time, the device, and what you saw, with a screenshot. Hide private details in screenshots.

## Before you start

- [ ] The developer confirms that the release is on staging, and gives you an Admin login.
- [ ] You have an email address for a test customer that has no Vowed account, and can open its inbox.
- [ ] You have a computer for the Admin, and an iPhone (Safari) and an Android phone (Chrome) for the customer and guests.
- [ ] Use invented names and wedding details. **Do not transfer money.** Payments are only recorded.

## 1. Prepare the business settings (Admin, computer)

| #   | Do this                                                                                        | Expected                                                                                      | Result |
| --- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------ |
| 1.1 | Log in as the Admin                                                                            | **Bookings** opens. The menu has no Dashboard or Storage monitoring                           |        |
| 1.2 | Open **Settings** and enter the WhatsApp number                                                | "WhatsApp number saved."                                                                      |        |
| 1.3 | Under **Invitation publishing**, make sure that it is **On**                                   | "Couples can publish their invitations."                                                      |        |
| 1.4 | Create an active package, "Test package", for RM 79, with camera, gallery and wishes           | It is in the package list. Videos cannot be chosen. QR code and downloads are always included |        |
| 1.5 | Create two active add-ons: "Test cards", RM 2, maximum 50, and "Test booth", RM 450, maximum 1 | Both are in the add-on list                                                                   |        |

## 2. The website (visitor, phone)

| #   | Do this                                        | Expected                                                                   | Result |
| --- | ---------------------------------------------- | -------------------------------------------------------------------------- | ------ |
| 2.1 | Open the homepage without logging in           | It shows the test package and add-ons with the right prices                |        |
| 2.2 | Switch between Bahasa Melayu and English       | Everything is readable in both. Nothing promises videos or downloads       |        |
| 2.3 | Tap the WhatsApp button of the package         | WhatsApp opens a chat with the business number, with the package filled in |        |
| 2.4 | Open `/admin` and `/couple` without logging in | Both ask you to log in                                                     |        |

## 3. The customer account (Admin, then customer on a phone)

The email provider is not chosen yet. Staging sends from a temporary Gmail account, so this part can be tested, except for the final sender in 3.2 and whether emails from it reach the inbox instead of spam. Repeat 3.1 and 3.2 once the provider is set up. If no email arrives, note 3.2 to 3.6 as **Not tested**, and continue from part 4 with an existing customer account.

| #   | Do this                                                                | Expected                                                                 | Result |
| --- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------ |
| 3.1 | Admin: create the customer with the test email address                 | The status is **Invitation sent**                                        |        |
| 3.2 | Customer: open the email and its link                                  | "Set your password" opens. Note the sender and whether it was in spam    |        |
| 3.3 | Try the passwords `short1`, `0123456789` and `onlyletters`             | Each is refused, with the reason                                         |        |
| 3.4 | Choose a password of at least 10 characters with a letter and a number | The Couple portal opens, without events                                  |        |
| 3.5 | Log out, then log in with the new password                             | The Couple portal opens                                                  |        |
| 3.6 | Open the link in the email again                                       | "This link cannot be used"                                               |        |
| 3.7 | Log in as someone who had an account before this release               | The old password still works, also when it is shorter than 10 characters |        |

## 4. The booking (customer, phone)

| #   | Do this                                                                        | Expected                                                            | Result |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ------ |
| 4.1 | Start a booking. Choose the test package, 20 cards and 1 booth                 | The total is **RM 569**                                             |        |
| 4.2 | Enter 51 cards                                                                 | Refused: from 0 to 50                                               |        |
| 4.3 | Set 20 cards again, complete the wedding details and phone number, and send it | The booking is listed as **Waiting for approval**, with RM 569      |        |
| 4.4 | Tap the WhatsApp link of the booking                                           | WhatsApp opens with the booking details filled in. Send the message |        |
| 4.5 | Send a second booking and withdraw it                                          | It shows as withdrawn. The first one is unchanged                   |        |

## 5. Approval and payment (Admin, computer)

| #   | Do this                                                                       | Expected                                                         | Result |
| --- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------ |
| 5.1 | Open the booking                                                              | Package, add-ons, phone number and total match part 4            |        |
| 5.2 | Correct the add-ons to 30 cards                                               | The total becomes **RM 589**                                     |        |
| 5.3 | Approve the booking                                                           | It waits for payment. The customer sees the new total            |        |
| 5.4 | Open the chat with the customer                                               | WhatsApp opens with the customer's number                        |        |
| 5.5 | Confirm a payment of RM 79                                                    | Refused: it must be exactly RM 589                               |        |
| 5.6 | Confirm RM 589 with the reference `TEST-001`                                  | "The event was created."                                         |        |
| 5.7 | Open the event                                                                | It shows the purchase, the add-ons to deliver, and the deadlines |        |
| 5.8 | Record another booking for the customer, and confirm it with `TEST-001` again | Refused: this payment is already recorded                        |        |
| 5.9 | Change the price of the test package                                          | The booked event and its purchase keep RM 589                    |        |

## 6. Setting up and publishing the event (customer, phone)

| #   | Do this                                                                     | Expected                                                                                                               | Result |
| --- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------ |
| 6.1 | Open the Couple portal                                                      | The booking is **Booked**, and the event is ready to set up                                                            |        |
| 6.2 | Admin: pause publishing at **Settings**                                     | "Publishing is paused."                                                                                                |        |
| 6.3 | Enter the names, time and venue. Choose a theme and write a welcome message | The preview shows them, and they are saved. "Publishing is temporarily unavailable" is shown, without a Publish button |        |
| 6.4 | Admin: turn publishing on. Customer: reload and publish                     | The invitation link and a QR code appear                                                                               |        |
| 6.5 | Admin: pause publishing again, then open the invitation link                | The published invitation still works. Turn publishing on again afterwards                                              |        |

## 7. The guests (iPhone and Android)

| #   | Do this                                                         | Expected                                                 | Result |
| --- | --------------------------------------------------------------- | -------------------------------------------------------- | ------ |
| 7.1 | Scan the QR code from another screen                            | The invitation opens without an app or account           |        |
| 7.2 | Open the link inside WhatsApp                                   | It also works there                                      |        |
| 7.3 | Join with a name and send a wish                                | The wish is accepted                                     |        |
| 7.4 | Take a photo, and choose one from the gallery                   | Both upload, the right way up                            |        |
| 7.5 | Customer: open **Guest album** and **Guest wishes**             | The photos and the wish are there, under the right guest |        |
| 7.6 | Customer: switch photos off in **Guest sharing**. Guest: reload | The guest can no longer add photos                       |        |
| 7.7 | Customer: change the welcome message                            | The same link shows the new text                         |        |

## 8. Corrections and cancelling (Admin, computer)

| #   | Do this                                                                                                            | Expected                                                                                                                                                    | Result |
| --- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 8.1 | Move the wedding date by a week, with a reason                                                                     | The new date is shown, with the same link and payment. Nothing was booked or paid again                                                                     |        |
| 8.2 | Correct the payment reference of the event, with a reason                                                          | The history shows who changed it, when, and why                                                                                                             |        |
| 8.3 | Decline an unpaid booking, with a reason                                                                           | The customer sees that it was declined                                                                                                                      |        |
| 8.4 | Customer: open **Bookings and payment**                                                                            | It says to contact Dua Dara on WhatsApp to move, cancel or ask about a refund, and that cancelling does not refund automatically. There is no cancel button |        |
| 8.5 | Cancel the event without a reason, then with one                                                                   | It needs a reason. Then guests see that the invitation is not available, and the payment is still shown, unchanged                                          |        |
| 8.6 | Record a new booking for the same customer and total. Confirm it with the payment reference of the cancelled event | Refused: the payment cannot be used again                                                                                                                   |        |
| 8.7 | Confirm it with the reference `TEST-002` and the full total                                                        | "The event was created."                                                                                                                                    |        |
| 8.8 | Deactivate the customer, try to log in, then reactivate the customer                                               | Login is refused, then works again                                                                                                                          |        |

In 8.6, use the corrected reference from 8.2. The rules are in [cancellations and refunds](PROJECT_CONTEXT.md#cancellations-and-refunds).

## After the test

- [ ] Deactivate the test package and add-ons, so that nobody books them.
- [ ] Give the results to the developer.

**Not part of this test,** because it is not built yet: password recovery, album downloads, videos, storage warnings and the redesigned guest pages. Refunds are handled outside Vowed.

| Tested by | Date | Devices | Result: accepted / not accepted |
| --------- | ---- | ------- | ------------------------------- |
|           |      |         |                                 |
