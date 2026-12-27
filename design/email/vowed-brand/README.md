# Vowed brand kit

Logo: two interlocking wedding rings; the gold overlap doubles as a camera lens.
Colours: Dark Olive #303B2D · Champagne Gold #C7A66D · Ivory #F7F3E9.
Wordmark: Cormorant Garamond 600, converted to outlines (no font needed). Tagline: Instrument Sans 600.

## logo/
- vowed-logo(.svg/.png) — horizontal, for light backgrounds
- vowed-logo-reversed — horizontal, for Dark Olive / dark backgrounds
- vowed-logo-stacked(-reversed) — centred version
- vowed-mark(-reversed) — rings only
- vowed-app-icon — rounded-square icon (512 px PNG)

## web/  → copy into the Angular project's public/ folder as public/images/
- vowed-logo-email.png — used by the invite email (must be reachable at {SiteURL}/images/vowed-logo-email.png)
- favicon.svg, favicon-32.png, apple-touch-icon.png, vowed-app-icon-192/512.png

Example <head> tags:
  <link rel="icon" href="/images/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/images/favicon-32.png" sizes="32x32">
  <link rel="apple-touch-icon" href="/images/apple-touch-icon.png">

## email/vowed-invite-email.html  → Supabase: Authentication → Email Templates → "Invite user"
- Keeps your link: {{ .SiteURL }}/activate-account?token_hash={{ .TokenHash }}&type=invite
- The logo loads from {{ .SiteURL }}/images/vowed-logo-email.png — the Site URL must be your public domain
  (e.g. https://vowed.duadara.com), not localhost, or the logo won't show in Gmail/Outlook.
- Suggested subject: "Set up your Vowed account"
