# Testing JOIE on your own phone (16 December 2026)

Nothing here needs an Apple Developer or Google Play account, or any spending.

## What has been tested so far, and how

| Check                                                                                             | How it was tested                                     | Status                                                                             |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Installable web app (manifest, icons, service worker, offline notice, update prompt, Back button) | Chromium browser at phone size (390 × 844), automated | Passed                                                                             |
| Android test app (debug APK)                                                                      | Built by GitHub Actions (PR #51, 15 Dec)              | Builds. **Not run on a phone or emulator**                                         |
| iOS app                                                                                           | Unsigned simulator build by GitHub Actions (PR #51)   | Builds. **Not run on an iPhone** (a device build needs an Apple Developer account) |
| Physical-device testing                                                                           | Not done                                              | Needs you, with your phone                                                         |

## Option 1 (recommended): install the web app from the demo portal

1. On your phone, open the demo portal link that you use on your computer, and sign in the same way.
2. Choose **Customer**. The JOIE customer app opens in the browser.
3. Add it to your home screen:
   - **iPhone (Safari):** tap Share, then **Add to Home Screen**, then **Add**.
   - **Android (Chrome):** tap the ⋮ menu, then **Install app** (or **Add to Home screen**).
4. Open JOIE from the home-screen icon. It opens full screen, like an app.

The icon is a placeholder (JOIE in rosewood) until your designed app icon is ready.

What to try on the phone: browse and search, place an order and book a service, use the phone's
Back gesture, switch to Arabic, turn on flight mode for a moment (a "you appear to be offline"
notice should appear, and the app should still open), then turn it off again.

## Physical-device checklist (please tick on your phone)

Claude cannot test on a real phone. Everything below was checked only in a desktop browser set to
phone size. Please run it once on an iPhone (Safari) and, if you have one, an Android phone
(Chrome). Write the phone model and OS version at the top of your notes.

**Install and launch**

- [ ] The app installs from Share > Add to Home Screen (iPhone) or ⋮ > Install app (Android)
- [ ] The home-screen icon opens JOIE full screen, without the browser address bar
- [ ] The status bar and the notch or camera cut-out do not cover any text or buttons

**Navigation**

- [ ] The phone's Back gesture or button returns to the previous screen, not out of the app
- [ ] Opening a shared order or appointment link opens that screen after you sign in
- [ ] Closing and reopening the app within a few minutes keeps you signed in (it signs out when the app or tab is fully closed, by design)

**Shopping (customer)**

- [ ] Search, open a product, add it to the basket
- [ ] Check out with the simulated card (no real money moves), and see the order in Orders
- [ ] The keyboard does not hide the field you are typing in (address, card form, promo code)

**Booking (customer)**

- [ ] Open a salon, choose a service, a professional and a time
- [ ] Confirm and pay (simulated), and see the appointment in Appointments

**Account and language**

- [ ] Switch to Arabic from Account > Language: every screen reads right to left
- [ ] Reopen the app: it stays in Arabic
- [ ] Notifications, Privacy and Support open and read correctly in both languages

**Offline and updates**

- [ ] Turn on flight mode: the "you appear to be offline" notice appears and the app still opens
- [ ] Turn flight mode off: the notice disappears and pages load again
- [ ] After a new version is published, a "new version is ready" bar appears with a reload button

**Touch and readability**

- [ ] Every button is easy to tap with a thumb, with no mis-taps on small links
- [ ] Text is readable at your usual text size, and at the largest text size in phone settings
- [ ] Pinch-zoom works on product photos and text

**Business portal on a phone (optional)**

- [ ] Sign in to the business portal, open the menu, and move between Orders, Calendar and Finance
- [ ] Wide tables scroll sideways inside their panel, and the page itself does not

## Option 2: the Android test app (APK)

The APK is only useful for checking that the app installs and opens. It cannot talk to staging yet,
because the private staging access key is not built into an app that sits in a public repository's
build. Use Option 1 for real testing. A connected APK is possible later from a private build.

## Reporting problems

Tell me the phone model, the browser, what you did and what you saw (a screenshot helps).
