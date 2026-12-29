# Vowed database design

**Status on 20 December 2026**

| Area                                                      | State                                                      |
| --------------------------------------------------------- | ---------------------------------------------------------- |
| Profiles and packages                                     | Approved, committed and applied locally                    |
| Booking requests, events, purchases, storage and upgrades | **Approved.** Applied locally                              |
| Guests and wishes                                         | **Approved.** Applied locally, and used by the guest pages |
| Photos: uploads, quota and albums                         | Built and applied locally. Awaiting review                 |
| Videos, media deletion, retention and cleanup             | Draft only                                                 |

Nothing is on staging or production. Branch, commits and test results are in [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md#current-state).

- [`drafts/event_data_model.sql`](drafts/event_data_model.sql): the draft for videos, media deletion and cleanup.
- [`seed.sql`](seed.sql): Essential, Signature and Ultimate as development data.

### Approved decisions

- Guest capacity is advisory only.
- Basic packages support photos only. Higher packages may include video, once it is built. Until then the database refuses it in any package.
- Videos are limited to 30 seconds in every package. **The server does not check duration in the MVP.**
- Guests can upload once an event is published, and couples can switch uploads off.
- Photo quality is the same in every package.
- Sold events keep their package values when a package changes.
- Media, guest names, wishes and guest sessions are deleted when retention and a 7-day grace period have passed. Cancelled events follow the same deadline.
- Guests need only a self-declared name. There is no account, verification or CAPTCHA, and fake or duplicate guests are accepted in the MVP.
- Albums are grouped by guest. See [Guest albums](#guest-albums).
- Paid upgrades are allowed, including after publishing. They only add entitlements, and earlier purchases stay unchanged.
- Boomerang is a possible future feature.

### Changes made during implementation

- `cfg_business_setting` was left out at first. It was added with only the WhatsApp number, because an Admin must be able to change that without a release. The switch for publishing followed for the same reason.
- Photos and videos use separate Storage buckets, so an upload link for a photo cannot receive a video.
- Admins read and change `cfg_package` directly, under a row policy, instead of through functions. A save function would need about 17 parameters, and the constraints already validate the data.
- A trigger records package changes in `aud_activity_log`, so no change can skip it. The table starts with only what packages need, and the events migration extends it.
- A package with video must also include the camera or gallery upload.
- Feature and filter values use `snake_case`, such as `gallery_upload` and `golden_hour`. The package and booking pages use the same values. The sample data of the Couple pages still uses `guestAlbum`.
- A booking request keeps the whole `cfg_package` row as JSON instead of copied columns. `confirm_booking_payment` reads it back as a package. A later migration that adds a required column to `cfg_package` must also add it to open requests.
- Purchases are only ever added. Each keeps a copy of what the event included after it, so an upgrade does not erase what was originally bought. The planned function to replace a draft event's package is removed.
- An upgrade keeps the better value of the current event and the new package, and combines their lists.
- Admins read events, purchases and storage directly, under row policies, instead of through list functions.
- An event gets its link when it is published, because the couple's names are not known at booking.
- A published event keeps its deadlines in two columns when it moves earlier. Adding the lost days to `upload_days` would have inflated the entitlement each time the date moved.
- A booking request can name a package, so an Admin can correct it before confirming the purchase. The couple may leave it empty.
- Invitations have no table. An Admin needs only the current status, so it is on `mst_profile`. Whether a customer is deactivated is not copied there, because Auth already stores it.
- A booking has a `booking_number` from one sequence and a `reference` that the database calculates from it. The year is the year of booking in Malaysia, not of the wedding, because a wedding date can move and a reference cannot. The number never restarts, so it stays unique without the year. A trigger refuses changes to `id`, `booking_number` and `created_at`, also by the database owner. Couples can read `reference`, and nobody can read `booking_number` through the API.
- The audit log stores the event, the account and a reason. The customer and role are found through those.
- `trn_media` has a `storage_folder`, calculated from the event and media IDs. It holds the files `original` and `thumbnail`.
- One Edge Function, `guest-media`, reserves, confirms and lists. Separate functions would repeat the same code.
- Couples can read a file only while they can read its `trn_media` row. The draft checked only the event, which would have let them read rejected files.
- Reservations older than 3 hours stop holding space at once, without waiting for a cleanup job. Otherwise abandoned uploads could fill an album or block a guest.
- The guest's earlier prototype limit of 20 photos is removed, because there is no approved limit per guest.

## 1. Entities and relationships

```mermaid
erDiagram
    cfg_package ||--o{ mst_event : "current package of"
    cfg_package ||--o{ trn_event_purchase : "sold in"
    mst_profile ||--o{ trn_booking_request : sends
    mst_profile ||--o{ mst_event : owns
    trn_booking_request |o--o| mst_event : becomes
    trn_booking_request ||--o{ trn_booking_addon : "ordered with"
    cfg_addon ||--o{ trn_booking_addon : "agreed as"
    cfg_addon_group |o--o{ cfg_addon : "has options"
    mst_event ||--|{ trn_event_purchase : "paid by"
    mst_event ||--|| cfg_event_storage : "limited by"
    mst_event ||--o{ mst_guest : "joined by"
    mst_guest ||--o{ trn_media : uploads
    mst_guest ||--o{ trn_wish : writes
    mst_profile ||--o{ trn_event_purchase : "confirmed by"
    cfg_package |o--o{ aud_activity_log : about
    mst_event |o--o{ aud_activity_log : about
```

`mst_profile` extends `auth.users`, which Supabase manages. `aud_activity_log` also keeps the ID of the account that made a change, without a foreign key, so the history outlives the account. `trn_media` is a draft.

### Naming

| Prefix          | Used for                               | Tables                                                               |
| --------------- | -------------------------------------- | -------------------------------------------------------------------- |
| `cfg_`          | Settings an Admin changes              | `cfg_package`, `cfg_event_storage`                                   |
| `mst_`          | Core records                           | `mst_profile`, `mst_event`, `mst_guest`                              |
| `trn_`          | Activity                               | `trn_booking_request`, `trn_event_purchase`, `trn_media`, `trn_wish` |
| `aud_`          | History                                | `aud_activity_log`                                                   |
| `vw_`           | Views, readable only through functions | `vw_customer`                                                        |
| `ref_`, `rbac_` | Not needed yet                         | See [Unnecessary tables](#unnecessary-tables)                        |

- **Two less obvious choices:** a package is `cfg_` because Admins configure it and edits never affect sold events. A guest is `mst_` because media and wishes belong to it.
- **Primary keys** are `id`, with two exceptions. `mst_profile.user_id` and `cfg_event_storage.event_id` are the same value as the record they extend.
- **Times** end in `_at` and dates in `_on`. Every table has `created_at`, except `cfg_event_storage`, which no screen needs it for.
- **`updated_at` and `deleted_at` are left out.** The audit log records changes, and media deletion uses a status. No screen needs either column.
- **Amounts** are whole sen and end in `_sen`. **Indexes and constraints** start with the table name.
- **Functions, enum types, buckets and Supabase schemas** have no prefix.

## 2. Tables

### Required

| Table                  | Why it exists                                                                          | Read by                                       |
| ---------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------- |
| `mst_profile`          | Name and role of each Admin and couple. A customer is a profile with the `COUPLE` role | Own row                                       |
| `cfg_package`          | What can be sold                                                                       | Admin, directly. Public fields via a function |
| `trn_booking_request`  | What a couple asked for, and the outcome                                               | Couple, Admin                                 |
| `mst_event`            | Event, invitation, purchased package and lifecycle                                     | Couple, Admin                                 |
| `trn_event_purchase`   | Each payment for an event                                                              | Admin                                         |
| `trn_payment`          | History only: attempts to pay with the former test bank                                | Couple, Admin                                 |
| `cfg_addon`            | Optional products and services                                                         | Admin, directly. Public fields via a function |
| `cfg_addon_group`      | A service whose add-ons are options                                                    | Admin, directly                               |
| `trn_booking_addon`    | The add-ons of one booking, with the agreed name and price                             | Through functions                             |
| `cfg_business_setting` | One row: the business WhatsApp number, and whether couples can publish                 | Admin. Each value via a function              |
| `cfg_payment_provider` | History only: the former test bank                                                     | Server only                                   |
| `cfg_event_storage`    | Storage ceiling and internal note. Separate because couples can read `mst_event`       | Admin                                         |
| `mst_guest`            | Guest name and session, per event                                                      | Couple, without the token                     |
| `trn_media`            | Photos and videos                                                                      | Couple                                        |
| `trn_wish`             | Written wishes                                                                         | Couple                                        |
| `aud_activity_log`     | Who changed what, when and why                                                         | Admin, one event at a time via a function     |

### Unnecessary tables

| Table                                    | Why not                                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `rbac_role`, `rbac_permission`           | There are two fixed roles, held in one column. Add them when staff need different permissions |
| `mst_customer`                           | It would repeat `mst_profile`                                                                 |
| `mst_invitation`                         | Each event has exactly one invitation, so its fields are on `mst_event`                       |
| `ref_theme`, `ref_filter`, `ref_feature` | These are fixed lists that match frontend code. A new row would do nothing without a release  |
| `cfg_package_feature`                    | Features are a short list on the package. Nothing needs to be stored per feature              |
| `trn_guest_session`                      | One guest is one browser session. Sharing a session between devices is not planned            |
| Separate photo and video tables          | Upload, storage, cleanup and access rules are the same                                        |
| Storage usage totals                     | Calculated from `trn_media`, so they cannot become wrong                                      |
| Media quality settings                   | Application configuration                                                                     |
| Add-on stock and schedules               | An Admin checks availability by hand                                                          |

## 3. Columns

### Required, where the reason is not obvious

| Column                                                                                              | Reason                                                                                          |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `mst_event`: `package_name`, `upload_days`, `retention_days`, `features`, `themes`, `photo_filters` | Copied at booking, so package edits cannot change a sold event                                  |
| `mst_event`: `uploads_end_on`, `retention_ends_on`                                                  | Calculated from the event date and the kept deadlines, so they are always correct               |
| `mst_event`: `kept_uploads_end_on`, `kept_retention_ends_on`                                        | Minimum deadlines of a published event that has moved                                           |
| `mst_event`: `cancelled_at`                                                                         | A cancelled event stays on record. The reason is in the audit log                               |
| `trn_event_purchase`: `payment_id`, `verified_by_user_id`                                           | Exactly one is set: the online payment or the Admin that confirmed it                           |
| `trn_event_purchase`: `is_simulated`                                                                | Paid with the former test bank, so it is not revenue                                            |
| `trn_booking_addon`: `addon_name`, `unit_price_sen`                                                 | Copied when agreed, so add-on edits cannot change a booking                                     |
| `trn_booking_addon`: `total_sen`                                                                    | Calculated, so it always matches price and quantity                                             |
| `trn_booking_addon`: `group_id`                                                                     | The service when the option was agreed. Unique per booking, so there is one option of each      |
| `trn_booking_request`: `approved_total_sen`                                                         | The total that was approved last. The current total is always calculated                        |
| `trn_booking_request`: `customer_update_needed`                                                     | The package or add-ons changed, and no Admin has confirmed that the customer knows              |
| `trn_booking_request`: `contact_phone`                                                              | Payment instructions go there. Digits only, so a WhatsApp link works                            |
| `trn_booking_request`: `booking_number`, `reference`                                                | For people to name a booking. Links and functions use `id`                                      |
| `mst_event`: `replaces_event_id`                                                                    | History only. Linked a rebooking to a cancelled event before payments could no longer be reused |
| `trn_booking_request`: `package_id`, `quoted_price_sen`, `package_snapshot`                         | The package that was chosen, if any, with its price and contents at that moment                 |
| `mst_event`: `uploads_enabled`, `wishes_enabled`                                                    | Switches for the couple during the upload period                                                |
| `trn_event_purchase`: `package_name`, `entitlements`, `amount_sen`                                  | What was actually sold, even if the event or package later changes                              |
| `trn_media`: `kind`, `storage_folder`                                                               | Calculated, so they always match the file type and IDs                                          |
| `trn_media`: `size_bytes`, `thumbnail_size_bytes`                                                   | Storage consumption                                                                             |
| `trn_media`: `status`                                                                               | Needed for safe uploads and deletion. See [section 6](#6-media-lifecycle-and-storage)           |
| `mst_guest`: `token_hash`                                                                           | Identifies the guest without storing the secret                                                 |
| `mst_profile`: `invitation_status`, `invitation_attempted_at`, `invitation_sent_at`, `activated_at` | Shows Admins where each customer is, and limits resending                                       |
| `mst_profile`: `self_registered`                                                                    | Tells Admins that no invitation was sent                                                        |
| `aud_activity_log`: `customer_id`                                                                   | The customer an entry is about. No foreign key, so it outlives a deleted customer               |

### Removed or left out

| Column                                                | Reason                                                                                                                                          |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Photo and video count limits                          | Storage is the limit                                                                                                                            |
| `guest_capacity`                                      | Guests cost almost nothing to store, and a strict limit would turn away real guests at the wedding. Packages keep `recommended_for` as guidance |
| File size, resolution, compression and video duration | Application configuration                                                                                                                       |
| Storage warning threshold and enforcement mode        | One fixed rule: warn at 80%, stop at the ceiling                                                                                                |
| Video duration and media dimensions on `trn_media`    | No screen needs them, and the browser's values cannot be trusted                                                                                |

Promotional prices and badges could also be left out of the first release. They stay because the earlier package brief asked for them.

## 4. Business rules and constraints

| Rule                                                                                                    | Enforced by                                              | State               |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------- |
| Retention is longer than the upload period                                                              | Constraint on packages and events                        | Enforced            |
| A promotion needs a price, start and end, and must be cheaper                                           | Constraints                                              | Enforced            |
| A package with video includes the camera or gallery upload                                              | Constraint                                               | Enforced            |
| Only Admins change packages, and every change is recorded                                               | Row policy and trigger                                   | Enforced            |
| The chosen theme is in the purchased package                                                            | Constraint                                               | Enforced            |
| A published event has names, time, venue, theme and welcome message                                     | Constraint                                               | Enforced            |
| A booking request and its event have the same customer                                                  | Foreign key                                              | Enforced            |
| Each event has one original package purchase                                                            | Unique index                                             | Enforced            |
| Confirming a booking twice creates one event                                                            | `confirm_booking_payment`                                | Enforced            |
| Only an Admin confirms a payment, and no event exists without one                                       | `confirm_booking_payment`                                | Enforced            |
| The payment equals the package price plus all add-ons                                                   | `confirm_booking_payment`                                | Enforced            |
| A booking keeps the agreed add-on names and prices                                                      | `trn_booking_addon`, `set_booking_addons`                | Enforced            |
| Add-ons are active and within their maximum quantity when chosen. An agreed quantity can always go down | `set_booking_addons`                                     | Enforced            |
| An Admin approves and confirms only the version of a booking that they read                             | `booking_version`                                        | Enforced            |
| A booking has at most one option of each service, with a quantity of 1                                  | Unique and check constraints on `trn_booking_addon`      | Enforced            |
| A changed total ends the approval                                                                       | `mark_booking_changed`                                   | Enforced            |
| After a changed package or add-on, approval and payment need the confirmation that the customer knows   | `approve_booking_request`, `confirm_booking_payment`     | Enforced            |
| Nobody agrees to a price that changed unseen                                                            | `record_booking_request`                                 | Enforced            |
| Every package includes the QR code and downloads                                                        | Constraint                                               | Enforced            |
| Correcting a payment reference or date needs a reason                                                   | `correct_payment`, constraint                            | Enforced            |
| Upgrades are paid, only add entitlements, and leave earlier purchases unchanged                         | `upgrade_event`, constraint                              | Enforced            |
| Extensions, date changes and cancellations need a reason                                                | Constraint                                               | Enforced            |
| A couple cannot change dates, package values or status                                                  | Column permissions                                       | Enforced            |
| Moving a published event never shortens its deadlines, unless an Admin allows it                        | `update_event_date`                                      | Enforced            |
| The booked package is the one on the request                                                            | `confirm_booking_payment`                                | Enforced            |
| An open request keeps the agreed price and contents                                                     | Trigger on `trn_booking_request`                         | Enforced            |
| A deactivated customer gets no booking                                                                  | `lock_customer_for_booking`                              | Enforced            |
| A person who registers can only become a couple, once, with a verified email                            | `complete_registration`, primary key                     | Enforced            |
| A customer needs a verified email to send a booking                                                     | `submit_booking_request`                                 | Enforced            |
| One open request per customer, event name and date                                                      | Unique index                                             | Enforced            |
| A booking reference is unique and never changes                                                         | Constraints, generated column, trigger                   | Enforced            |
| A booking reference is not accepted as a payment reference                                              | Trigger on `trn_event_purchase`                          | Enforced            |
| A payment reference is recorded once, also after its event was cancelled                                | Trigger on `trn_event_purchase`                          | Enforced            |
| Only an approved request is paid or booked                                                              | `confirm_booking_payment`                                | Enforced            |
| Simulated purchases are not revenue                                                                     | Trigger on `trn_event_purchase`, `revenue_purchase` view | Enforced            |
| A payment moved from a cancelled event counts as revenue once                                           | `confirm_booking_payment`, `revenue_purchase` view       | Enforced            |
| Nobody publishes an event while an Admin has paused publishing, which is the default                    | `publish_event`                                          | Enforced            |
| A cancelled event cannot be edited, upgraded, moved or published                                        | `lock_event_for_admin`, `publish_event`, row policy      | Enforced            |
| Sold packages, buyers, and Admins who confirmed a payment cannot be deleted                             | Foreign keys                                             | Enforced            |
| Wishes belong to a guest of the same event                                                              | Foreign key                                              | Enforced            |
| Media belongs to a guest of the same event                                                              | Foreign key                                              | Enforced            |
| Guests join and send wishes only during the upload period                                               | `join_event`, `send_wish`                                | Enforced            |
| Wishes need the package feature and the couple's switch                                                 | `send_wish`                                              | Enforced            |
| Guest sessions end with retention, completion or cancellation                                           | `is_open_to_guests`                                      | Enforced            |
| Guests upload only during the upload period, while the couple allows it                                 | `reserve_upload`                                         | Enforced            |
| Package features, file types, file sizes and the storage ceiling                                        | `reserve_upload`, `confirm_upload`, Storage bucket       | Enforced for photos |
| Filters apply only to camera photos                                                                     | Constraint                                               | Enforced            |
| Guests with media cannot be deleted                                                                     | Foreign key                                              | Enforced            |
| Media, guests and wishes are deleted 7 days after retention ends, also for cancelled events             | Daily job                                                | Drafted             |

- **Event states:** `draft` → `published` → `completed`. An Admin can cancel a draft or published event, which is final. Publishing cannot be undone. Nothing sets `completed` until the cleanup job exists.
- **Booking requests:** `submitted` becomes `approved`, and `approved` becomes `booked`, or `submitted` again when its total changes. Both can become `declined`, `cancelled` or `withdrawn`.
- **Online payments:** `started` or `pending` becomes `succeeded`, `failed`, `cancelled` or `review`, and `review` becomes `resolved`. Attempts have their own table because `trn_event_purchase` holds only confirmed payments.
- **The event date** is changed only by an Admin, with a reason, because both periods count from it. A published event keeps its end dates when it moves earlier, unless the Admin explicitly allows shorter ones.

## 5. Packages and event configuration

| Set by     | What                                                                                 | Where                                       |
| ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------- |
| Admin      | Price, upload days, retention days, features, themes, filters, storage, availability | `cfg_package`                               |
| Booking    | A copy of the purchased values                                                       | `mst_event`, `cfg_event_storage`            |
| Couple     | Invitation text, chosen theme, decoration, language, upload and wish switches        | `mst_event`                                 |
| Developers | Media quality, file limits, abuse guards                                             | Application configuration and SQL functions |

- **Sample packages** differ by video, themes, filters, upload period (3, 7 or 30 days), retention (14, 30 or 90 days) and storage (10, 30 or 60 GB). All values are placeholders.
- **Availability:** `active` is public, `hidden` can still be assigned by an Admin, and `inactive` cannot be sold.
- **Paid upgrades:** `upgrade_event` adds a purchase and raises the event's entitlements, before or after publishing.
- **Free extensions:** `extend_event` gives one event more storage or time, with a reason. It is not a purchase.

### Media settings

| Setting                    | Photo                                        | Video                                        | Enforced by                |
| -------------------------- | -------------------------------------------- | -------------------------------------------- | -------------------------- |
| Stored type                | JPEG                                         | MP4, MOV, WebM                               | Browser, database, Storage |
| Maximum size               | 5 MB                                         | 50 MB                                        | Browser, database, Storage |
| Thumbnail                  | 200 KB                                       | 200 KB                                       | Browser, database          |
| Resolution and compression | 2048 px, 80–85%, aiming for 300 KB to 1.5 MB | 1280 px, 4 Mbps when recording (about 15 MB) | Browser                    |
| Duration                   | –                                            | 30 seconds                                   | Browser only               |

Test these values on real phones before finalising them. The server's types and sizes are in `media_size_limit` and the bucket settings. The browser values are in [`photo-processor.service.ts`](../src/app/features/guest/photo-processor.service.ts).

**Photo input:** guests may choose JPEG, PNG, WebP, HEIC or HEIF. The browser converts every photo to JPEG, so the server accepts only JPEG. It uses its own decoder, so HEIC works in Safari and not in most other browsers. A photo that cannot be opened is marked on the gallery page with advice to choose a JPEG or PNG copy. Converting HEIC everywhere needs a decoder library of about 1 MB or more, so decide that after testing on real phones.

**Photo filters** are calculated per pixel in [`photo-filter.ts`](../src/app/features/guest/camera/photo-filter.ts), because Safari does not reliably support filters on a canvas. The decorative frame of a style (names, date, border) is drawn by [`photo-frame.ts`](../src/app/features/guest/camera/photo-frame.ts), both in the camera preview and into the saved photo and its thumbnail. Photos from the gallery get neither.

**Video duration:** a modified browser could send a longer video, but never one above 50 MB. Checking duration on the server needs a service that decodes every video. Add it only if the limit becomes mandatory.

**Photo-only packages** are protected three times: `reserve_upload` rejects videos, the photo bucket accepts only JPEG up to 5 MB, and the `guest-media` function reads the file's first bytes to reject a disguised file.

## 6. Media lifecycle and storage

**Photo uploads, the storage ceiling and albums are built.** Videos, deleting media and the cleanup job are still drafts, so expired media is hidden but not yet deleted.

### Event periods

| Period                           | Guests                                         | Couple                                                                                  |
| -------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| Published until `uploads_end_on` | Join, upload, send wishes, see their own media | Full album access                                                                       |
| Until `retention_ends_on`        | See the invitation and their own media         | Full album access, including deleting                                                   |
| Next 7 days                      | Nothing                                        | Nothing. An Admin can still extend the event                                            |
| After that                       | Nothing                                        | Media, guests and wishes are deleted. Event details, purchases and the audit log remain |

- Both dates are included, in Malaysian time.
- The upload period starts at publishing, so guests can share photos before the wedding. Couples can switch uploads off until they want them.
- An upload reserved before the deadline may finish shortly after it.

### Media states

```mermaid
stateDiagram-v2
    [*] --> reserved: space is held
    reserved --> uploaded: real files were checked
    reserved --> deleting: rejected, or abandoned for 3 hours
    uploaded --> deleting: deleted by the couple, or 7 days after retention
    deleting --> [*]: files deleted, then the row
```

- **Rows are deleted after their files,** because the row is the only record of where the files are.
- **Cleanup waits 3 hours after the reservation.** Signed upload URLs last 2 hours, so deleting sooner could let a late upload recreate a file.
- **Large videos:** Supabase recommends [resumable uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads) above 6 MB. They stay valid for up to 24 hours, so adopting them means a longer cleanup delay.

### Guest albums

**Built for photos,** except downloading and deleting. An album is every available file of one guest, grouped by `mst_guest.id`, never by name. There is no album table.

| Screen          | Loads                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Couple: albums  | One page of guests with uploaded media: name, photo count, video count and up to three thumbnails          |
| Couple: album   | One page of that guest's files as thumbnails. View, download or delete single files, or download the album |
| Guest: my album | One page of files for the current session. The guest home may show a few recent ones                       |

- **The database counts and groups.** The browser never loads all files to build the list.
- **Lists use thumbnails only,** for videos too, and load them as they scroll into view. The full file loads when it is opened or downloaded.
- **Guests see only their own files.** A shared gallery needs separate approval.

### Downloads

**Approved, not built.** The MVP creates downloads in the browser and adds no paid service.

| Download           | Approach                                                                |
| ------------------ | ----------------------------------------------------------------------- |
| One photo          | The file itself. The most reliable choice on a phone                    |
| Selected photos    | One small ZIP                                                           |
| One guest's album  | One ZIP, or several parts when it is large                              |
| The complete event | Several ZIP parts, with one folder per guest. Recommended on a computer |

- **Folder names** combine the guest's name with part of their ID, so guests with the same name never share a folder.
- **Find the size of each part by testing real devices.** Do not choose it in advance.
- **Never** load a whole wedding into browser memory, start thousands of separate downloads, or build large ZIP files in an Edge Function.
- Consider a background archive service only if testing shows that the browser is not enough.

### Storage ceiling

All events share one Supabase Storage. An event's allocation is a limit that the backend checks on every upload. It reserves no physical space, so the allocations of all events together can be larger than the plan. **Watch the real total.**

**Possible after launch: Cloudflare R2** for the media files. It is not planned or evaluated yet. Compare the cost of storage and downloads with real usage first. Moving would change the signed upload and download links in `guest-media`, the access rules of the bucket, the cleanup job, and copying the existing files. The records and limits in `trn_media` would stay.

- Usage is the total of every media row, including thumbnails, space reserved in the last 3 hours, and files waiting for deletion.
- Files of an abandoned or rejected upload stay in Storage until the cleanup job exists. Guests and couples cannot open them.
- The ceiling always applies, and an Admin can raise it at any time. Guests see only "album is full".
- **Customers therefore see the storage limit, and nothing is called unlimited.** Anyone with the link can upload, so without a ceiling one person could run up the bill.
- Before selling it, add an alert to the Admin at 80%. Nobody watches a dashboard during a wedding.

Cost beyond the Supabase Pro plan's included 100 GB of [storage](https://supabase.com/docs/guides/storage/pricing) and 250 GB of [downloads](https://supabase.com/docs/guides/platform/manage-your-usage/egress), checked in December 2026:

| Event                                                           | Storage used | 90 days of storage | One full download |
| --------------------------------------------------------------- | ------------ | ------------------ | ----------------- |
| 10,000 photos at 1 MB and 200 videos at 10 MB (estimated sizes) | 12 GB        | $0.77              | $1.08             |
| Ultimate, filled to its sample ceiling                          | 60 GB        | $3.83              | $5.40             |

## 7. Security and data integrity

| Data                  | Guest                          | Couple                            | Admin                                                            |
| --------------------- | ------------------------------ | --------------------------------- | ---------------------------------------------------------------- |
| Event and invitation  | Published events, via function | Own: read, edit invitation fields | Read all. Change via functions                                   |
| Storage and purchases | No                             | No                                | Read all. Change via functions, except the internal storage note |
| Audit log             | No                             | No                                | One event's entries, via function                                |
| Media and files       | Own, via signed URLs           | Own events until retention ends   | Totals only, never the files                                     |
| Wishes                | Send only                      | Own events                        | Totals only                                                      |

- **Isolation:** every table has RLS enabled, and all default permissions are removed first. The server key can use only `mst_profile` and the functions granted to it.
- **Roles** come only from `mst_profile`, never from the browser.
- **Sessions** are checked in the database, so an ended session or a banned account loses access at once. Admin access needs a login with the password. See [Sessions and Admin access](README.md#sessions-and-admin-access).
- **Guest sessions:** the browser creates a 256-bit secret for one event, and only its SHA-256 hash is stored. Every guest function finds the guest and event from that secret, so a guest cannot name another guest or event. No function returns other guests' information. Clearing the browser creates a new guest.
- **Session expiry** follows the event instead of a stored date, so an extension, a date change or a cancellation applies at once.
- **Supabase anonymous sign-in was not used.** It would create an Auth account per guest and give guests the same database role as couples.
- **Links:** slugs end in a random suffix, so they cannot be guessed from names.
- **Concurrent uploads:** `reserve_upload` locks the event's storage row, so one event's reservations are checked one at a time. Events do not block each other.
- **Retries:** the browser chooses the media ID, so repeating a request does not create a second file.
- **Real files are checked.** Signed URLs do not enforce the declared size, so `confirm_upload` rejects larger files. A link cannot replace a file that already arrived.
- **The app makes view links that work for one hour,** also after an event is cancelled or a session ends. Anyone who receives a link can open that one file until then. A couple can make longer ones by calling Storage directly. Closing that needs a function that makes the links for them.
- **Abuse guards:** 10 wishes per guest per hour, and 1,000 new guests per event in 10 minutes. The drafted total of 5,000 guests is removed, because it was a fixed capacity and anyone with the link could have used it up. 20 unfinished uploads and 300 files per guest per hour. Drafted for videos: 30 per guest per hour. Rejoining resets the guest guards, which is accepted for the MVP. Add a CAPTCHA only if real abuse appears.
- **Location data:** processed photos lose it. Gallery videos may keep it, so tell guests or remove it.

## 8. Main decisions and reasons

1. **Copy package values onto the event.** Versioned packages would also protect sold events, but every read would need another join and Admins would see old versions.
2. **Separate the upload and retention periods.** Couples get time to download a finished album, and "upload longer" becomes something to sell.
3. **Limit storage, not photos or guests.** Storage is the real cost, and one clear limit is easier to explain.
4. **Wait 7 days before deleting expired media.** Deletion is permanent, and the wait costs almost nothing.
5. **Keep technical media settings out of the database.** One change then applies to every event.
6. **Keep fixed lists as database types.** They prevent invalid values without extra tables.
7. **Calculate usage instead of storing it.** On a development PC, a reservation took about 2 ms with 3,000 files in the event and 17 ms with 50,000.
8. **Let couples delete media,** with an audit entry recording how many files were deleted.

## Functions

Errors use an HTTP status and a stable code in `details`. Admin functions call the existing `require_customer_admin()` and write to the audit log in the same transaction. "Done" means applied locally. Parameters and errors are in [README.md](README.md#bookings-and-events).

| Caller                      | Function                                                                                                                                                                                                                                                                                                                                                                                                                                                        | State    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Admin                       | `list_customers`, `get_customer`, `update_customer`, `start_invitation_resend`, `set_customer_active`, `delete_customer`                                                                                                                                                                                                                                                                                                                                        | Done     |
| Public                      | `list_public_packages`: with the storage limit and printed invitations. `list_public_addons`, `get_whatsapp_number`                                                                                                                                                                                                                                                                                                                                             | Done     |
| Admin                       | `create_booking_request`, `approve_booking_request`, `correct_booking_addons`, `correct_payment`, `list_booking_requests`, `get_booking_request`, `correct_booking_request`, `cancel_booking_request`, `confirm_booking_payment`, `list_events`, `get_event`, `list_event_history`, `list_booking_history`, `correct_event_details`, `upgrade_event`, `extend_event`, `update_event_date`, `cancel_event`, `correct_request_package`, `decline_booking_request` | Done     |
| Admin                       | `get_event_storage_report`: comes with media. Reopening an event during the 7-day grace period comes with cleanup                                                                                                                                                                                                                                                                                                                                               | To build |
| Couple                      | `publish_event`: rejected after the upload period and while publishing is paused. `is_publishing_enabled`, `submit_booking_request`, `withdraw_booking_request`, `list_own_bookings`                                                                                                                                                                                                                                                                            | Done     |
| Couple                      | `list_guest_albums`                                                                                                                                                                                                                                                                                                                                                                                                                                             | Done     |
| Couple                      | `delete_media`                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Drafted  |
| Guest                       | `get_invitation`, `join_event`, `get_guest_session`, `send_wish`                                                                                                                                                                                                                                                                                                                                                                                                | Done     |
| `guest-media` Edge Function | `reserve_upload`, `find_guest_upload`, `confirm_upload`, `list_guest_media`                                                                                                                                                                                                                                                                                                                                                                                     | Done     |
| Daily job                   | `complete_expired_events`, `claim_media_for_deletion`, `finish_media_deletion`, `delete_expired_guests`                                                                                                                                                                                                                                                                                                                                                         | Drafted  |

Cleanup needs one more Edge Function, `media-cleanup`. Building a ZIP in an Edge Function is not realistic, because hosted functions [are limited](https://supabase.com/docs/guides/functions/limits) to 256 MB of memory and 2 seconds of CPU time.

| `reserve_upload` check, in order            | Error code              |
| ------------------------------------------- | ----------------------- |
| Token valid and event open                  | `GUEST_SESSION_INVALID` |
| Upload period                               | `UPLOAD_PERIOD_ENDED`   |
| Uploads switched on                         | `UPLOADS_DISABLED`      |
| File type                                   | `UNSUPPORTED_TYPE`      |
| Source, video and filter are in the package | `NOT_IN_PACKAGE`        |
| File size                                   | `FILE_TOO_LARGE`        |
| Storage ceiling                             | `ALBUM_FULL`            |
| Abuse guards                                | `TOO_MANY_UPLOADS`      |

## Still open

These questions are open:

| Question                                                | Current behaviour  | Recommendation                          |
| ------------------------------------------------------- | ------------------ | --------------------------------------- |
| May an Admin extend storage or time for free?           | Yes, with a reason | Keep                                    |
| Must an upgrade cost more than zero?                    | Yes                | Keep. Use an extension for free changes |
| Is 14 days of retention enough on the smallest package? | Sample value       | Consider 30                             |
| Package prices, storage, periods and contents           | Sample values      | Dua Dara to confirm                     |

## Migration sequence

Each step is one ticket with its functions, tests and README update.

1. Rename `profiles` to `mst_profile`. **Committed:** `20261220100051_rename_profiles_to_mst_profile.sql`
2. Types, packages and the audit log. **Committed:** `20261220100922_create_packages.sql`
3. Booking requests, events, purchases, event storage and upgrades. **Committed:** `20261220101804_create_events.sql`, `20261220104223_events_business_rules.sql` and `20261220110221_record_event_replacements.sql` Agreed packages and unpaid bookings: `20261222135128_booking_requests.sql`. Approval and simulated payments: `20261222150000_online_payments.sql`. Event list, history and corrections: `20261222170000_admin_event_management.sql`. Manual payment, add-ons and settings: `20261225100000_retire_simulated_payments.sql`, `20261225110000_booking_addons_and_manual_payment.sql` and `20261225120000_business_settings.sql`. Pausing publishing: `20261225140000_pause_publishing.sql`. No payment reuse: `20261227100000_refuse_payment_reuse.sql`. All are applied on staging.
4. Guests and wishes: invitation, joining, guest session and sending wishes. **Committed:** `20261220104539_create_guests_and_wishes.sql`
5. Done: photos, their Storage bucket and the `guest-media` function. Videos are drafted.
6. Deleting media, and retention and cleanup jobs. The database part is drafted. **Must be live before the first paid event's retention ends.**

The remaining steps add tables and functions, and extend the list of audit actions. Delete the drafts once everything has moved.

## Verification

**Implemented tables:** the integration suites run on the local Supabase stack, with real sign-ins and the API. Current results are in [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md#current-state). They cover access for each role, package edits after a sale, duplicate and simultaneous bookings, upgrades, and audit records. Commands are in [README.md](README.md).

**Draft for videos, deletion and cleanup:** it still loads on top of the current migrations, but its behaviour was last tested before the guest module was built. At that time, 146 checks passed on a scratch PostgreSQL 17, on top of the real migrations, with simplified stand-ins for Supabase Auth and Storage. They covered simultaneous joins and uploads, storage limits, retries, deadlines and cleanup. **That script is not in the repository.** Write these cases as integration tests when each draft becomes a migration.

**Still to test:**

- Signed URLs after they expire.
- An Admin upgrading an event while the couple publishes it.
- Cleanup when Storage fails halfway.
- iPhone and Android: filters, HEIC photos, video recording and playback, and large uploads on weak mobile data.
