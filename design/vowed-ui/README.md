# Vowed UI: Angular code from the client proposal design

The approved design as **Angular 22 standalone components**. It matches the Vowed stack:

- Signals, `input()`, `@if`/`@for`
- OnPush change detection
- SCSS with design tokens
- No UI library and no Tailwind
- Instrument Sans + Cormorant Garamond

It compiles with `ngc` under `strict` + `strictTemplates` (checked against @angular/core 22.3, TypeScript 6).

**It is frontend only.** Every screen reads from `shared/data/sample-data.ts`, and those values are labelled "Sample" in the UI. Supabase wiring is marked with `TODO` comments.

## What's inside

```
src/styles/_vowed-tokens.scss     brand colours, fonts, radii, wedding themes (CSS custom properties)
src/styles/_vowed-base.scss       global building blocks: .vw-pane .vw-card .vw-btn .vw-input .vw-table …
src/app/shared/models/            ServicePackage, EventBooking, BookingStatus, isLocked(), formatRm()
src/app/shared/data/              SAMPLE data only (replace with Supabase)
src/app/shared/ui/                vw-icon, vw-status, vw-meter, vw-stat, vw-sample, vw-lock-banner
src/app/features/guest/           guest journey + camera with 8 presets  (GUEST_ROUTES)
src/app/features/couple/          booking request, locked package, guest uploads (COUPLE_ROUTES)
src/app/features/admin/           packages, package edit, new booking, customer bookings,
                                  storage monitoring, event storage (ADMIN_ROUTES)
public/images/vowed/              venue backdrops + 4 sample photos (placeholders, replace before launch)
design/                           the HTML mocks + DESIGN.md, for visual comparison
```

## Apply it to the Vowed repo (ask Claude in VS Code)

1. Unzip into the repo root. `src/` and `public/` merge into the existing folders, and `design/` is reference only.
2. In the Claude panel, paste:

> Read `README.md` and `design/DESIGN.md`. Integrate the new Vowed UI code into this project without breaking anything:
> 1. Merge `src/styles/_vowed-tokens.scss` and `_vowed-base.scss` into our existing `src/styles.scss` tokens. Keep our existing token names where they overlap and alias the `--v-*` names, so there is one source of truth.
> 2. Self-host the extra preset fonts (Bodoni Moda, Pinyon Script, JetBrains Mono) in `public/fonts/` like Cormorant Garamond and Instrument Sans.
> 3. Add `GUEST_ROUTES` under `e/:eventSlug`, and add `COUPLE_ROUTES` and `ADMIN_ROUTES` behind our existing auth/role guards in `app.routes.ts`.
> 4. Reuse our shared `SUPABASE_CLIENT`. Don't create a new client.
> 5. Move files to match our folder and naming conventions, run Prettier, and make `ng build` and the Vitest tests pass.
> Show me the plan first. Don't wire Supabase data yet; keep the sample data.

3. Then wire data **one area at a time**: "Replace the sample data in the guest flow with Supabase…".

## Business rules baked into the UI

1. **One package = one event.** A customer can have several bookings, each with its own guest capacity, photos per guest, features and retention.
2. **Locked after publish.** `isLocked(booking)` is true for `published` and `completed`. Only drafts can change package or internal allocation, in admin only.
3. **No upgrades or extra storage for couples.** Couples never see GB: they see guests, photos and percentages. There are no top-up, upgrade or storage-request flows anywhere.
4. **Manual payment.** The "Confirm booking" button needs a payment reference plus the "verified manually" checkbox. No gateway.
5. **Guests have no accounts.** They see only their own photos.
   - Camera and upload redirect to `limit-reached` when the guest has no photos left, and to `uploads-closed` when the event is full.
   - **Enforce both server-side too**, in an RPC or RLS check. The UI check is only for UX.
6. **RSVP is optional** ("coming later"). Voice messages are out of scope.

## Camera notes (`features/guest/camera`)

- **Live preview and capture:**
  - The live preview uses `getUserMedia` with `facingMode`.
  - Zoom uses hardware `zoom` when the phone supports it, otherwise a CSS scale plus a cropped capture.
  - The front camera is mirrored.
- **Preview step:** the shutter grabs an *unfiltered* frame, so the guest can still change preset in the preview. "Upload photo" bakes the preset's CSS filter into the JPEG with `ctx.filter`.
- **Not done yet:**
  - The decorative overlay (names, date, frame) is DOM-only and is not yet drawn into the saved photo. See the `TODO` in `usePhoto()`.
  - Older Safari ignores `ctx.filter`. Test on iPhone, and if needed apply filters server-side or with a small WebGL/pixel pass.
- **Camera access:** permission errors fall back to "Upload from gallery". Camera access needs HTTPS (localhost is fine).

## Not included yet

These screens exist in `design/screens/` and follow the same patterns:

- Public homepage, login and states
- Couple dashboard and invitation editor
- Admin dashboard
