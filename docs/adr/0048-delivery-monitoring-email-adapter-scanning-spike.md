# ADR-0048: Image caching, job monitoring, inactive SMTP adapter, test scripts and the ClamAV sandbox measurement

- Status: Accepted (SMTP adapter inactive; ClamAV in Vercel Sandbox rejected for production)
- Date: 2026-12-03
- Context: founder brief of 3 December 2026 (sections 3 and 4: A2, A5, A11; image delivery,
  monitoring, crash handling, load and security scripts, provider-independent email).

## Decisions

1. **Image delivery.** Signed image URLs (`media/…`) now expire on the next whole hour instead of
   exactly five minutes after signing, so every page in that hour gets the same URL. The storage
   route answers images with `Cache-Control: public, max-age=<seconds left>, immutable` and
   `CDN-Cache-Control: public, s-maxage=<seconds left>`, so Vercel's CDN and browsers can cache
   them, but never past the URL's own expiry. Private documents (`private/…`) keep their exact
   short expiry and `private, no-store`. Uploads are unchanged. Trade-off: a removed image can
   still be served from cache for up to one hour.
2. **Background-job monitoring.** Every scheduled run records when it finished and which steps
   failed (`cron_ticks.last_finished_at`, `last_failed_steps`, migration 0030). The public
   `GET /v1/health/jobs` reports `ok`, `idle`, `failing` (503) or `stale` (503) with no personal
   data. With request-driven schedules (ADR-0044) an idle site is `idle`, not broken.
   `.github/workflows/uptime.yml` checks readiness and jobs every 6 hours (about 120 Actions
   minutes a month) and opens an issue on failure. It was off until the founder approved it; since 16 December 2026 it runs by default (`UPTIME_CHECKS_ENABLED=false` pauses it, ADR-0051).
3. **Provider-independent email (inactive).** `NOTIFY_PROVIDER=smtp` with `SMTP_URL` sends the
   existing templates over standard SMTP using the open-source `nodemailer`, with TLS required
   (a server without STARTTLS is refused; tested). It shares the email budget and gives the slot
   back on failure. No email provider is approved (A5), so staging and production stay on
   `none` with admin-assisted verification. Activation needs the founder's approval of a mailbox.
4. **Crash handling.** The customer app installs global handlers and a recovery screen; reports
   are anonymous, scrubbed of emails and digit runs, and capped at five per session. The portals
   report page errors by digest and route only.
5. **Test scripts** (all use fictional demo accounts and the simulated payment system):
   `scripts/load/checkout-race.mjs` (last units, T04), `scripts/load/booking-race.mjs` (same
   professional and time, T07), `scripts/security/probe.mjs` (headers, CORS, sessions, forged
   tokens, tampered links, error hygiene, hostile input, body limits, T03 role boundaries, T12
   throttling) and `scripts/security/zap-baseline.sh` (OWASP ZAP passive scan in Docker). The
   probe also runs in CI. Results are recorded in the consolidated report, separated by where they
   ran.

## ClamAV in Vercel Sandbox (A2), measured 3 December 2026

One non-persistent sandbox (2 vCPU, 4 GB, fra1), stopped after the test:

| Step                                                             | Result                              |
| ---------------------------------------------------------------- | ----------------------------------- |
| Install ClamAV 1.5.4 (Ubuntu image, apt)                         | 9 s                                 |
| Download signatures (freshclam, 108 MB on disk, 168 MB transfer) | 8 s                                 |
| clamd ready                                                      | 9.3 s, about 966 MB resident memory |
| Scan EICAR / clean 2 MB file (warm clamd)                        | detected in 9 ms / clean in 166 ms  |
| One-shot `clamscan` (cold, loads signatures)                     | 9.2 s                               |
| Whole session                                                    | 82 s, 37 s active CPU               |

Hobby limits (Vercel docs, Sandbox pricing): 5 active-CPU hours, 420 GB-hours of memory,
5,000 creations and 20 GB transfer a month; sessions end after 45 minutes; usage beyond the
allowance is not charged but sandbox creation is paused. A fresh sandbox per upload therefore costs
roughly 30 to 40 s of active CPU and 170 MB of transfer, about **100 to 150 scans a month before
the transfer allowance pauses the feature** (transfer is the tightest limit, then CPU at about 500).
Keeping clamd warm is impossible beyond 45 minutes on Hobby.

**Decision:** suitable for occasional staging tests only. Not reliable for production: a pause
would block every document upload, signatures would have to be downloaded per scan, and the Hobby
plan is for non-commercial use. Production document uploads stay blocked (unchanged). Nothing
paid was activated.
