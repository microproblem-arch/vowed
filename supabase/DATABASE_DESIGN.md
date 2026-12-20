# Vowed database design

**Status: conditionally approved on 20 December 2026.** The `mst_profile` rename and the packages migration are applied locally. Events, guests and media are still drafts.

- [`drafts/event_data_model.sql`](drafts/event_data_model.sql): tables, access rules, and the functions whose limits must hold under concurrent calls.
- [`seed.sql`](seed.sql): Essential, Signature and Ultimate as development data.

### Approved decisions

- Guest capacity is advisory only.
- Basic packages support photos only. Higher packages may include video.
- Videos are limited to 30 seconds in every package. **The server does not check duration in the MVP.**
- Guests can upload once an event is published, and couples can switch uploads off.
- Photo quality is the same in every package.
- Sold events keep their package values when a package changes.
- Expired media is deleted after a 7-day grace period.
- Paid upgrades are allowed, including after publishing. They only add entitlements, and earlier purchases stay unchanged.
- Boomerang is a possible future feature.

### Changes since approval

- `cfg_business_setting` is removed. See [Unnecessary tables](#unnecessary-tables).
- Photos and videos use separate Storage buckets, so an upload link for a photo cannot receive a video.
- Admins read and change `cfg_package` directly, under a row policy, instead of through functions. A save function would need about 17 parameters, and the constraints already validate the data.
- A trigger records package changes in `aud_activity_log`, so no change can skip it. The table starts with only what packages need, and the events migration extends it.
- A package with video must also include the camera or gallery upload.
- Feature and filter values use `snake_case`, such as `gallery_upload` and `golden_hour`. The frontend still uses `guestAlbum`, so it must change when it is connected.
- `trn_media` has a `storage_key`, calculated from the event and media IDs.

## 1. Entities and relationships

```mermaid
erDiagram
    cfg_package ||--o{ mst_event : "current package of"
    cfg_package ||--o{ trn_event_purchase : "sold in"
    mst_profile ||--o{ trn_booking_request : sends
    mst_profile ||--o{ mst_event : owns
    trn_booking_request |o--o| mst_event : becomes
    mst_event ||--|{ trn_event_purchase : "paid by"
    mst_event ||--|| cfg_event_storage : "limited by"
    mst_event ||--o{ mst_guest : "joined by"
    mst_guest ||--o{ trn_media : uploads
    mst_guest ||--o{ trn_wish : writes
    mst_profile |o--o{ aud_activity_log : about
    mst_event |o--o{ aud_activity_log : about
```

`mst_profile` extends `auth.users`, which Supabase manages.

### Naming

| Prefix          | Used for                  | Tables                                                               |
| --------------- | ------------------------- | -------------------------------------------------------------------- |
| `cfg_`          | Settings an Admin changes | `cfg_package`, `cfg_event_storage`                                   |
| `mst_`          | Core records              | `mst_profile`, `mst_event`, `mst_guest`                              |
| `trn_`          | Activity                  | `trn_booking_request`, `trn_event_purchase`, `trn_media`, `trn_wish` |
| `aud_`          | History                   | `aud_activity_log`                                                   |
| `ref_`, `rbac_` | Not needed yet            | See [Unnecessary tables](#unnecessary-tables)                        |

- **Two choices to check:** a package is `cfg_` because Admins configure it and edits never affect sold events. A guest is `mst_` because media and wishes belong to it.
- **Primary keys** are `id`, with two exceptions. `mst_profile.user_id` and `cfg_event_storage.event_id` are the same value as the record they extend.
- **Times** end in `_at` and dates in `_on`. Every table has `created_at`, except `cfg_event_storage`, which no screen needs it for.
- **`updated_at` and `deleted_at` are left out.** The audit log records changes, and media deletion uses a status. No screen needs either column.
- **Functions, enum types, buckets and Supabase schemas** have no prefix.

## 2. Tables

### Required

| Table                 | Why it exists                                                                          | Read by                                       |
| --------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------- |
| `mst_profile`         | Name and role of each Admin and couple. A customer is a profile with the `COUPLE` role | Own row                                       |
| `cfg_package`         | What can be sold                                                                       | Admin, directly. Public fields via a function |
| `trn_booking_request` | What a couple asked for, and the outcome                                               | Couple, Admin                                 |
| `mst_event`           | Event, invitation, purchased package and lifecycle                                     | Couple, Admin                                 |
| `trn_event_purchase`  | Each payment for an event                                                              | Admin                                         |
| `cfg_event_storage`   | Storage ceiling and internal note. Separate because couples can read `mst_event`       | Admin                                         |
| `mst_guest`           | Guest name and session, per event                                                      | Couple, without the token                     |
| `trn_media`           | Photos and videos                                                                      | Couple                                        |
| `trn_wish`            | Written wishes                                                                         | Couple                                        |
| `aud_activity_log`    | Who changed what, when and why                                                         | Admin                                         |

### Unnecessary tables

| Table                                    | Why not                                                                                                                                                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rbac_role`, `rbac_permission`           | There are two fixed roles, held in one column. Add them when staff need different permissions                                                                                                                                 |
| `mst_customer`                           | It would repeat `mst_profile`                                                                                                                                                                                                 |
| `mst_invitation`                         | Each event has exactly one invitation, so its fields are on `mst_event`                                                                                                                                                       |
| `ref_theme`, `ref_filter`, `ref_feature` | These are fixed lists that match frontend code. A new row would do nothing without a release                                                                                                                                  |
| `cfg_package_feature`                    | Features are a short list on the package. Nothing needs to be stored per feature                                                                                                                                              |
| `trn_guest_session`                      | One guest is one browser session. Sharing a session between devices is not planned                                                                                                                                            |
| Separate photo and video tables          | Upload, storage, cleanup and access rules are the same                                                                                                                                                                        |
| Storage usage totals                     | Calculated from `trn_media`, so they cannot become wrong                                                                                                                                                                      |
| Media quality settings                   | Application configuration                                                                                                                                                                                                     |
| `cfg_business_setting`                   | It would hold one row: a business name, WhatsApp number, support email and default language. These rarely change, so they belong in application configuration. Add the table if Dua Dara needs to edit them without a release |

## 3. Columns

### Required, where the reason is not obvious

| Column                                                                                              | Reason                                                                                |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `mst_event`: `package_name`, `upload_days`, `retention_days`, `features`, `themes`, `photo_filters` | Copied at booking, so package edits cannot change a sold event                        |
| `mst_event`: `uploads_end_on`, `retention_ends_on`                                                  | Calculated from the event date, so they are always correct                            |
| `mst_event`: `uploads_enabled`, `wishes_enabled`                                                    | Switches for the couple during the upload period                                      |
| `trn_event_purchase`: `package_name`, `amount_sen`                                                  | What was actually sold, even if the package later changes                             |
| `trn_media`: `kind`, `storage_key`                                                                  | Calculated, so they always match the file type and IDs                                |
| `trn_media`: `size_bytes`, `thumbnail_size_bytes`                                                   | Storage consumption                                                                   |
| `trn_media`: `status`                                                                               | Needed for safe uploads and deletion. See [section 6](#6-media-lifecycle-and-storage) |
| `mst_guest`: `token_hash`                                                                           | Identifies the guest without storing the secret                                       |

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

| Rule                                                                          | Enforced by                       |
| ----------------------------------------------------------------------------- | --------------------------------- |
| Retention is longer than the upload period                                    | Constraint on packages and events |
| A promotion needs a price, start and end, and must be cheaper                 | Constraints                       |
| The chosen theme is in the purchased package                                  | Constraint                        |
| A published event has names, time, venue, theme and welcome message           | Constraint                        |
| A booking request and its event have the same customer                        | Foreign key                       |
| Media and wishes belong to a guest of the same event                          | Foreign key                       |
| Filters apply only to camera photos                                           | Constraint                        |
| Each event has one original package purchase                                  | Unique index                      |
| Sold packages, customers with events, and guests with media cannot be deleted | Foreign keys                      |
| A couple cannot change dates, package values or status                        | Column permissions                |

- **Event states:** `draft` → `published` → `completed`. Publishing cannot be undone.
- **Booking requests:** `submitted` becomes `booked`, `declined` or `withdrawn`.
- **The event date** is changed only by an Admin, with a reason, because both periods count from it.

## 5. Packages and event configuration

| Set by     | What                                                                                 | Where                                       |
| ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------- |
| Admin      | Price, upload days, retention days, features, themes, filters, storage, availability | `cfg_package`                               |
| Booking    | A copy of the purchased values                                                       | `mst_event`, `cfg_event_storage`            |
| Couple     | Invitation text, chosen theme, decoration, language, upload and wish switches        | `mst_event`                                 |
| Developers | Media quality, file limits, abuse guards                                             | Application configuration and SQL functions |

- **Sample packages** differ by video, themes, filters, upload period (3, 7 or 30 days), retention (14, 30 or 90 days) and storage (10, 30 or 60 GB). All values are placeholders.
- **Availability:** `active` is public, `hidden` can still be assigned by an Admin, and `inactive` cannot be sold.
- **Draft events:** an Admin can change the package, with a reason.
- **After publishing:** an Admin can raise storage or extend either period, with a reason. Paid upgrades add a row to `trn_event_purchase`.

### Media settings

| Setting                    | Photo                                        | Video                                        | Enforced by                |
| -------------------------- | -------------------------------------------- | -------------------------------------------- | -------------------------- |
| Stored type                | JPEG                                         | MP4, MOV, WebM                               | Browser, database, Storage |
| Maximum size               | 5 MB                                         | 50 MB                                        | Browser, database, Storage |
| Thumbnail                  | 200 KB                                       | 200 KB                                       | Browser, database          |
| Resolution and compression | 2048 px, 80–85%, aiming for 300 KB to 1.5 MB | 1280 px, 4 Mbps when recording (about 15 MB) | Browser                    |
| Duration                   | –                                            | 30 seconds                                   | Browser only               |

Test these values on real phones before finalising them. The server's types and sizes are in `media_size_limit` and the bucket settings. A test must confirm the browser uses the same values.

**Photo input:** guests may choose JPEG, PNG, WebP, HEIC or HEIF. The browser converts every photo to JPEG, so the server accepts only JPEG. Not every browser can read HEIC, so the photo processor needs a fallback or a clear error message.

**Video duration:** a modified browser could send a longer video, but never one above 50 MB. Checking duration on the server needs a service that decodes every video. Add it only if the limit becomes mandatory.

**Photo-only packages** are protected three times: `reserve_upload` rejects videos, the photo bucket accepts only JPEG up to 5 MB, and `confirm-upload` reads the file's first bytes to reject a disguised file.

## 6. Media lifecycle and storage

### Event periods

| Period                           | Guests                                         | Couple                                                    |
| -------------------------------- | ---------------------------------------------- | --------------------------------------------------------- |
| Published until `uploads_end_on` | Join, upload, send wishes, see their own media | Full album access                                         |
| Until `retention_ends_on`        | See the invitation and their own media         | Full album access, including deleting                     |
| Next 7 days                      | Nothing                                        | Nothing. An Admin can still extend the event              |
| After that                       | Nothing                                        | Media is deleted. Event details, guests and wishes remain |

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

### Storage ceiling

- Usage is the total of every media row, including thumbnails, reserved space and files waiting for deletion.
- The ceiling always applies, and an Admin can raise it at any time. Guests see only "album is full".
- **"Unlimited photos" therefore needs the words "subject to fair use".** Anyone with the link can upload, so without a ceiling one person could run up the bill.
- Before selling it, add an alert to the Admin at 80%. Nobody watches a dashboard during a wedding.

Cost beyond the Supabase Pro plan's included 100 GB of [storage](https://supabase.com/docs/guides/storage/pricing) and 250 GB of [downloads](https://supabase.com/docs/guides/platform/manage-your-usage/egress), checked in December 2026:

| Event                                                           | Storage used | 90 days of storage | One full download |
| --------------------------------------------------------------- | ------------ | ------------------ | ----------------- |
| 10,000 photos at 1 MB and 200 videos at 10 MB (estimated sizes) | 12 GB        | $0.77              | $1.08             |
| Ultimate, filled to its sample ceiling                          | 60 GB        | $3.83              | $5.40             |

## 7. Security and data integrity

| Data                      | Guest                          | Couple                            | Admin                        |
| ------------------------- | ------------------------------ | --------------------------------- | ---------------------------- |
| Event and invitation      | Published events, via function | Own: read, edit invitation fields | Via functions                |
| Storage, purchases, audit | No                             | No                                | Via functions                |
| Media and files           | Own, via signed URLs           | Own events until retention ends   | Totals only, never the files |
| Wishes                    | Send only                      | Own events                        | Totals only                  |

- **Isolation:** every table has RLS enabled, and all default permissions are removed first. Edge Functions can call only the functions granted to them.
- **Roles** come only from `mst_profile`, never from the browser.
- **Guest sessions:** the browser creates a 256-bit secret, and only its SHA-256 hash is stored. Clearing the browser creates a new guest.
- **Links:** slugs end in a random suffix, so they cannot be guessed from names.
- **Concurrent uploads:** `reserve_upload` locks the event's storage row, so one event's reservations are checked one at a time. Events do not block each other.
- **Retries:** the browser chooses the media ID, so repeating a request does not create a second file.
- **Real files are checked.** Signed URLs do not enforce the declared size, so `confirm_upload` rejects larger files.
- **Abuse guards:** per guest, 20 unfinished uploads, 300 files and 30 videos per hour. Per event, 5,000 guests. Rejoining resets the guest guards, so the storage ceiling is the final protection. Add a CAPTCHA to joining if abuse appears.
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

Errors use an HTTP status and a stable code in `details`. Admin functions call the existing `require_customer_admin()` and write to the audit log in the same transaction.

| Caller         | Function                                                                                                                                                                 | State    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| Public         | `list_public_packages`: no storage fields                                                                                                                                | Done     |
| Admin          | `create_booking`, `list_events`, `get_event_storage_report`                                                                                                              | To build |
| Admin          | `change_draft_package`, `update_event_date`, `update_event_storage`, `extend_event`: each needs a reason. `extend_event` can reopen an event while its files still exist | To build |
| Admin          | `upgrade_event`: nothing the couple has may be reduced                                                                                                                   | To build |
| Admin          | `list_booking_requests`, `decline_booking_request`                                                                                                                       | To build |
| Couple         | `publish_event`: rejected after the upload period. `withdraw_booking_request`                                                                                            | To build |
| Couple         | `delete_media`                                                                                                                                                           | Drafted  |
| Guest          | `get_invitation`, `get_guest_session`, `rename_guest`, `send_wish`: wishes follow the upload period                                                                      | To build |
| Guest          | `join_event`                                                                                                                                                             | Drafted  |
| Edge Functions | `reserve_upload`, `confirm_upload`                                                                                                                                       | Drafted  |
| Daily job      | `complete_expired_events`, `claim_media_for_deletion`, `finish_media_deletion`                                                                                           | Drafted  |

Four Edge Functions are needed: `reserve-upload`, `confirm-upload`, `my-media` and `media-cleanup`. Building one ZIP in an Edge Function is not realistic, because hosted functions [are limited](https://supabase.com/docs/guides/functions/limits) to 256 MB of memory and 2 seconds of CPU time. Test browser downloads before promising a ZIP.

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

| Question                                                  | Recommendation                          |
| --------------------------------------------------------- | --------------------------------------- |
| Is 14 days of retention enough on the smallest package?   | Consider 30                             |
| How long are guest names and wishes kept after retention? | Agree on a period. The draft keeps them |

[PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) still excludes short videos and unlimited uploads, and [DESIGN.md](../design/vowed-ui/design/DESIGN.md) rules out changes after publishing. Update both to match the approved decisions.

## Migration sequence

Each step is one ticket with its functions, tests and README update.

1. ~~Rename `profiles` to `mst_profile`.~~ Done locally.
2. ~~Types, packages and the audit log, with sample packages in `seed.sql`.~~ Done locally.
3. Booking requests, events, purchases and event storage.
4. Guests and wishes.
5. Media and the Storage buckets.
6. Retention and cleanup jobs. **Must be live before the first paid event's retention ends.**

The remaining steps only add to the database. Delete the drafts once everything has moved.

## Verification

**Passed on the drafts:** 146 checks on PostgreSQL 17 with separate connections, using simplified stand-ins for Supabase Auth and Storage. They cover simultaneous joins and uploads, retries, isolation between couples, protected columns, package edits, media rules, the last day of each period, deletion by couples, and the 7-day delay.

**Still to test:**

- Access rules through the real API, Auth sessions and Storage policies.
- Signed URLs: expiry, overwriting, and files larger than declared or disguised.
- Publishing while an Admin changes the package, and cleanup when Storage fails halfway.
- iPhone and Android: filters, HEIC photos, video recording and playback, and large uploads on weak mobile data.

**Found in the application, not changed:**

- Filters are probably not saved on iPhones, because Safari [keeps canvas filters off by default](https://github.com/mdn/browser-compat-data/blob/main/api/CanvasRenderingContext2D.json). Confirm on a real iPhone.
- Screens still show photos per guest, guest capacity and retention in months. They must change with the steps above.
