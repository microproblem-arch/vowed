# Vowed email templates

All emails share one layout: ring logo, Dark Olive header band, ivory card, rounded button. **Only the invitation is in use.** Instead of the emails for signing up, logging in and resetting a password, the app will use [one email with a code](../../../supabase/templates/code.html) in the same design. The others are design references: do not add them to Supabase or send them until the work in their row is done.

The logo is not copied here. The app serves it from `public/images/vowed-logo-email.png`, and the original is in the [brand kit](../vowed-brand/README.md). The Site URL must be public, or the logo does not load in real inboxes.

## supabase/: account emails

| File                       | Subject                          | Status and what it needs first                                                                                                                                                     |
| -------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-invite-user.html`      | Set up your Vowed account        | **In use** as [`supabase/templates/invite.html`](../../../supabase/templates/invite.html). Change that file, not this one                                                          |
| `02-reset-password.html`   | Reset your Vowed password        | Reference. Needs a `/reset-password` page and password recovery, planned for Stage 2                                                                                               |
| `03-magic-link.html`       | Your Vowed sign-in link          | Reference. Needs an `/auth/confirm` page. Not planned                                                                                                                              |
| `04-change-email.html`     | Confirm your new email for Vowed | Reference. Needs an `/auth/confirm` page. With `double_confirm_changes` on, Supabase sends it to the old and the new address, so "Confirm your new email" is wrong for one of them |
| `05-reauthentication.html` | Your Vowed verification code     | Reference. Needs a page that asks for the code. `{{ .Token }}` has the length set in Supabase, now 6 locally and 8 on staging. Never write a length in the text                    |
| `06-confirm-signup.html`   | Confirm your email for Vowed     | Reference. Needs an `/auth/confirm` page and public registration, planned for Stage 3                                                                                              |

Each page must exchange `token_hash` with `verifyOtp` only when the customer presses a button, as `/activate-account` does. Otherwise email scanners that open links use up the token. Supabase removes HTML comments, so Outlook on Windows does not get its special button.

## booking/: messages about a booking

**Nothing sends these.** Sending them needs an approved email provider and separate approval. They follow the [booking rules](../../../PROJECT_CONTEXT.md#customer-registration-and-booking).

| File                        | When                                | Subject                                |
| --------------------------- | ----------------------------------- | -------------------------------------- |
| `01-booking-received.html`  | The customer sent a booking         | We received your booking request       |
| `02-booking-approved.html`  | An Admin approved it                | Your booking is approved               |
| `03-payment-confirmed.html` | An Admin confirmed the full payment | Your wedding event is ready to prepare |

| Placeholder                                             | Value                                                                                                      |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `{{site_url}}`                                          | Address of the environment, without a slash at the end                                                     |
| `{{customer_name}}`                                     | Name of the account. A booking has no bride and groom names yet                                            |
| `{{event_name}}`, `{{wedding_date}}`, `{{venue}}`       | From the booking. Every booking also has a reference, such as `VWD-2026-000123`. Add it before using these |
| `{{phone}}`                                             | Phone number of the booking                                                                                |
| `{{package_name}}`, `{{package_price}}`                 | As agreed in the booking, not from the current package                                                     |
| `{{package_detail}}`                                    | Optional line about what is included, such as printed invitations if a package has them                    |
| `{{addon_name}}`, `{{addon_detail}}`, `{{addon_price}}` | One row per add-on, for example "Printed cards", "30 × RM 3", "RM 90"                                      |
| `{{booking_summary}}`                                   | Short text such as "Photo booth, 30 printed cards", or empty                                               |
| `{{total}}`                                             | Total of the booking at that moment. For 02 and 03, the approved amount                                    |
| `{{whatsapp_url}}`                                      | `https://wa.me/<business number from Settings>?text=<encoded message>`                                     |

- Escape every value for HTML, because customers type some of them.
- Never add bank details, payment deadlines, photo limits, or text that says payments are non-refundable.
- Package and add-on rows are generic, so packages with physical invitations need new values, not a new layout.
