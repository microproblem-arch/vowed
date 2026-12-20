# Vowed: design handoff for Angular

This folder is the approved design for the Vowed client proposal. It is a **visual reference**, not code to copy into the app.

Each file in `screens/` is a static HTML mock. Open it in a browser to see the screen. Inline styles, `<x-dc>`, `<helmet>`, `<sc-for>`, `<sc-if>` and `{{ }}` come from the design tool. **Do not port them.** Rebuild each screen as Angular components using the tokens and rules below.

## Stack

- Angular frontend, Supabase backend and database.
- One responsive website, not an app. Four areas:
  - Public website
  - Admin portal (Dua Dara team)
  - Couple portal
  - Guest experience (phone browser, no app, no sign-up)

## Design tokens

- `vowed-tokens.css` is the single source of truth. Import it once globally (e.g. `styles.scss`) and use only `var(--v-*)` in components.
- **Brand colours:**
  - Dark Olive `#303B2D` (primary)
  - Ivory `#F7F3E9` (background)
  - Champagne Gold `#C7A66D` (accent: hairlines and decoration only, never text on ivory)
  - Cream `#E9DFCC` (secondary)
  - Charcoal `#222320` (text)
- **Wedding themes** only colour a couple's invitation. They are not brand palettes.
  - Glasshouse: `#DCE5D6` / `#2E4A2B`
  - Rose: `#F4E3E7` / `#7A3E5B`
  - Ivory: `#EFE6D3` / `#303B2D`
- **Fonts:**
  - Cormorant Garamond for headings
  - Instrument Sans for UI (the mocks use Inter as a stand-in)
  - Camera presets also use Bodoni Moda, Pinyon Script and JetBrains Mono

## Performance rules (mobile first)

- **Glass effect:** use the pre-blurred backdrop `assets/venue-blur.webp` with semi-opaque panes (`--v-glass`). Do **not** put `backdrop-filter` on cards or list items. Real blur is allowed only on fixed chrome (top bar, bottom nav, camera controls).
- **Touch targets:** at least 44 px. Guest screens use large, one-handed controls that stay readable outdoors.

## Business rules the UI must respect

**Booking and packages**
1. Each package covers **one event**. A customer account can have several independent event bookings, each with its own features, guest upload period and album retention. Guest numbers are guidance only, and there is no fixed limit on photos, videos or guests.
2. **Booking flow:**
   - The customer sends requirements, including expected attendance.
   - Admin recommends and assigns a package.
   - Payment is **confirmed manually**. No payment gateway.
3. Editing a package never changes an event that was already sold. After publishing, couples can't change their package. An Admin can increase storage or extend the upload or retention period. An Admin can also apply a paid upgrade after confirming the payment. It only adds to what the couple has. There are no downgrades.
4. **Storage is internal to admin.** Couples never see GB figures; they see guests, photos and videos. Describe unlimited uploads as subject to fair use.
5. All prices, limits and figures in the mocks are **sample values**. Keep them configurable and never hard-code them.

**Accounts and guests**
6. **Accounts:** no public sign-up. Dua Dara creates couple accounts.
7. **RSVP** is optional and not required to use the camera.
8. **Photo access:** guests see only their own photos. Admin has no unrestricted access to private wedding photos.
9. **Voice messages** are out of scope.

**Media**
10. **Photos** look the same quality in every package.
11. **Short videos** appear only when the event's package includes them, and recording stops at 30 seconds.
12. **Upload period:** guests can contribute from publishing until it ends, unless the couple switches uploads off. The couple keeps the album until retention ends.

Some mocks in `screens/` still show photos per guest, "photos left", guest capacity and retention in months. The rules above replace them.

## Screen map

| Area | File | Notes |
|---|---|---|
| Public | `public/home.html` | Landing page with enquiry |
| Public | `public/login.html` | Shared admin/couple sign-in |
| Public | `public/states-feedback.html` | Empty, loading, error and success states |
| Public | `public/sitemap.html` | Full information architecture |
| Public | `public/brand-tokens.html` | Visual token sheet |
| Guest | `guest/01` to `13` | Full guest journey. `04` camera and `05` preview show 8 presets (Original, Signature, Heritage, Editorial, Monochrome, Cinema, Postcard, Golden Hour). `06` is the preset reference |
| Couple | `couple/01` to `06` | Dashboard, invitation editor, booking request, locked package, guest uploads |
| Admin | `admin/01` to `07` | Dashboard, packages, package edit, new booking, customer bookings, storage monitoring, event storage |

## Assets

- `assets/sample-photo-*.webp` are **placeholder sample photos only**. Replace them with real, licensed photos before launch.
- `assets/venue*.webp` are the backdrop images.

## Suggested way to build

1. Global tokens and typography.
2. Shared UI components, e.g. `vw-button`, `vw-pane`, `vw-stat`, `vw-chip`, `vw-meter`, `vw-sidebar`.
3. One area at a time. Guest first, since it is most used on phones.

For each screen, compare against the HTML mock at its real width:
- mobile 390 px
- desktop 1440 px
