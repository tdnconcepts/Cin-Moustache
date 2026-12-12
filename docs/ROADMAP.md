# Remaining work

Status of the first version: complete simulated journey, admin, tests. Nothing below is started unless noted.

## Needs the owner's decision
- Final pricing, currency strategy, refund policy; whether 4K is an upsell or a tier.
- Brand: name/logo validation, final art direction, real photorealistic examples.
- Generation provider(s) and budget per film; quality bar for "it really looks like my pet".
- Legal texts (mentions légales, CGV incl. digital-content withdrawal rules, privacy policy/RGPD), photo
  retention period, cookie policy.
- Hosting target and domain.

## Before any real money flows
- **Real generation pipeline** behind `GenerationProvider` (identity preservation, multi-animal, music/SFX,
  moderation of custom prompts and uploaded images, watermarking, 4K upscaling). Developed and tested separately.
- **Stripe** provider + webhook; idempotent payment confirmation; receipts; VAT handling.
- **Transactional e-mail** provider, HTML templates, sender domain (SPF/DKIM).
- **Worker / webhooks** to advance jobs and send the "ready" e-mail without waiting for a page view.
- **Abuse limits**: done for order creation, uploads, free previews (per device and address) and retries — see
  ARCHITECTURE "Launch safeguards". Still open: bot protection in front of the site, a trusted proxy for the
  client address, shared counters if more than one server, owner validation of the default values.
- **Storage and database for the cloud**: object storage with signed URLs, Postgres, migrations, backups.
- **Data lifecycle**: unpaid creations are purged after the retention period and customers can delete their own
  data. Still open: retention period for photos of *paid* orders, a scheduled job instead of the request-triggered
  purge, deletion of the film itself on request.
- Security review: CSP, stricter upload scanning, admin accounts with roles/2FA, audit log.

## Product and UX
- Real example films and before/after pairs (then set `NEXT_PUBLIC_PLACEHOLDER_MEDIA=false`).
- Client-side image downscaling before upload (faster on mobile); HEIC is converted by iOS thanks to the file
  input's accepted types, but should be tested on real devices.
- Optional account and "my films" library; gift flow (send to someone on a date); reorder with saved pets.
- Failure e-mail for films: done. Still open: a support contact (the "needs our help" e-mail and the *À traiter*
  flag assume someone follows up), satisfaction/redo policy.
- English (and other) locales with prefixed URLs and `hreflang`; SEO pages per adventure; Open Graph video
  cards for shared films; analytics with consent.
- Accessibility audit with real assistive technology; usability test with the 45+ audience.

## Admin
- Search and pagination, CSV export, refunds, resend e-mail, per-template statistics, category editor UI
  (the API already accepts categories), translation fields for other locales, media library.

## Known limitations of the prototype
- Mock download is the same clip regardless of watermark/4K options.
- Share links point to `APP_URL` (localhost in development), so WhatsApp/Facebook previews only work once deployed.
- No schema migrations: delete `data/` to reset during development.
- `node:sqlite` prints an experimental warning.
