# Vowed deployment readiness

**Reviewed 10 December 2026** · `main` at commit `251b109`

The current build is ready to deploy to a demo environment. Hold off on sharing the link with the customer until the hosted guest flow passes a mobile smoke test. The repository has no checked-in deployment workflow or hosting configuration. A live staging URL has yet to be verified.

## Current architecture

Vowed is a standalone Angular 22 single-page app. Event-specific routes cover the wedding invitation, guest hub, camera capture, gallery selection, temporary album, and wishes. Event details come from a bundled mock catalog. Guest names, photos, and wishes live in browser memory and disappear on refresh. Each device has its own session, so guests cannot contribute to a shared album or guestbook today. [Routes](src/app/app.routes.ts) · [Mock events](src/app/core/data/mock-events.ts) · [Photo storage](src/app/core/services/session-album.service.ts) · [Wish storage](src/app/core/services/session-wish.service.ts)

## Recommended path to a customer demo

1. **Use one HTTPS demo environment.** Serve `dist/vowed/browser` at the root of a dedicated preview hostname. Configure `/e/...` routes to fall back to `index.html` so invitation links work when opened directly or refreshed. HTTPS is required for camera access on the hosted preview. [Angular deployment guide](https://angular.dev/tools/cli/deployment) · [W3C camera API](https://www.w3.org/TR/mediacapture-streams/)
2. **Prepare one sample wedding.** Correct the default invitation date. It says “Saturday, 18 October 2026,” but that date was a Sunday. Use sample photos and tell the customer that photos and wishes reset on refresh. [Sample invitation data](src/app/core/data/mock-events.ts#L8)
3. **Rehearse before sharing the link.** On iPhone Safari and Android Chrome, open the invitation directly, test camera permission and gallery selection, add a photo to the album, and submit a wish. If the customer expects guests on multiple phones to contribute to one shared album or guestbook, plan for a backend with event-level access controls, a database for event and wish data, and private object storage for photos.

## Verification

| Check | Result |
| --- | --- |
| `npm run build` | Passed. Static files were generated in `dist/vowed/browser`. |
| `npm test -- --watch=false` | Passed. The single test checks app creation. |
| Local static serving with Angular route fallback | A temporary HTTP server returned `200` for the invitation, guest routes, and sampled assets. |
| Hosted HTTPS and mobile guest flows | Pending deployment and real-device testing. |

**Next step** — Deploy the reviewed commit to a demo URL using the team’s existing static hosting, then run the mobile rehearsal before sharing the link.
