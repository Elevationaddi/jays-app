# 10. Arabic, English and right-to-left

## Languages

- Every interface string exists in **English and Arabic**: 1,765 keys per language in `packages/i18n/src/messages.ts`. A unit test fails the build if a key exists in one language and not the other.
- No interface text is written in the screens themselves; screens use keys. New designs should give each new label in both languages.
- Business content (product names, descriptions, store profiles, service names, legal documents) is entered in both languages by the business or admin. Customer-written text (reviews, tickets) appears in the language it was written in.
- **The working name "JAYS" has no Arabic name yet** (founder decision D1), so the Latin name appears in Arabic screens.

## How the language is chosen

| App                               | How                                                                                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer app                      | Device language at first start (Arabic if the device prefers Arabic). After sign-in, the account's saved language. Can be changed in Account (C-16). |
| Business portal and admin console | The language link in the top bar ("العربية" / "English"), saved in a cookie.                                                                         |

Emails, push notifications and invoices use the account's language.

## Right to left

- **Portals:** `<html lang="ar" dir="rtl">`; the whole layout mirrors (menus, tables, forms, icons with direction).
- **Customer app:** each screen sets `direction: rtl`; text fields align right; back buttons use "→" instead of "←".
- **What stays left to right inside Arabic text** (class `ltr` / `ltr-inline` in the portals; `ltr` fields in the app): order and booking numbers, SKUs, emails, phone numbers, URLs, licence numbers and codes.
- **Numbers:** amounts are formatted with `Intl` for the locale (`ar-AE` or `en-AE`), in AED; dates and times use the Asia/Dubai time zone with the locale's formatting.
- **Images are not mirrored** (product photos, logos). Directional icons (arrows, chevrons, progress) are.
- **Mixed text:** a Latin brand or product name inside an Arabic sentence must keep its own direction; avoid putting punctuation at the boundary.

## What the audit checked

On every portal screen in Arabic (62 screens, desktop and phone): `dir="rtl"` is set, and visible text with Latin letters but no Arabic letters was listed. After this round's fixes, the only Latin text left is fictional demo data (people's names, reviews, ticket messages, business names entered in English), emirate codes, category slugs, file names and the working name. Untranslated status codes that were found (payment status, admin status, audit actor) were fixed.

The customer app was checked by reviewing all Arabic screenshots.

## Design requirements

- Design every screen in both directions; do not rely on automatic flipping for icons with meaning (a "play" or "send" icon may need a mirrored version, a "check" does not).
- Arabic text needs more line height and often more width; leave room (labels can be 30% longer or shorter).
- Use the free fonts already chosen (Inter; IBM Plex Sans Arabic or Noto Sans Arabic) or other free fonts; no paid fonts.
- Show both language fields side by side where businesses and admins enter bilingual content.
