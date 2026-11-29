# 14. Claude Design master prompt

Copy the prompt below into Claude Design (or give it to a designer) together with this folder. Attach the screenshots in `screenshots/en/` and `screenshots/ar/` and the storyboard PDF. It asks for options, not a final brand.

---

You are designing the interface of a UAE beauty and lifestyle marketplace with three apps: a customer app (iOS, Android and web preview), a business portal (web) and an admin console (web). The product already works: 96 screens exist with real behaviour. Your job is the visual and interaction design, not new features. Everything you need is in the attached design handoff folder; read README.md first.

**What the product is.** Customers either **Shop Products** from many independent stores in one basket, or **Book Services** at salons, spas or at home. Businesses run **products only, services only, or both**, and switch between **Manage Products** and **Manage Services**. The platform team approves businesses, products and services and handles finance, support and moderation. Arabic and English, AED including VAT, all seven emirates.

**Fixed structure (do not change).**

1. The customer app starts with two equal choices, Shop Products and Book Services, and keeps a switch between them on the main screens. Switching never loses the basket or the person's place.
2. A business that runs both modes has a clear Manage Products / Manage Services switch; dashboard, storefront, reviews, finance and team are shared by both.
3. Every screen keeps the actions, fields and states listed for it in `screens/customer.md`, `screens/business.md` and `screens/admin.md`.
4. States are honest: payment, booking, approval, delivery and refund are shown as done only after the server confirms them. Show real availability only. Pilot targets are targets. Draft legal and tax documents say they are drafts.
5. Admin decisions always ask for a reason.

**Branding is not decided.** "JAYS" is a working name and the plum colour (#6B3F5E) is a working accent. Propose **two or three visual directions** (colour palette, type pairing, iconography style, illustration or photography approach, components), each named neutrally (Direction A, B, C). Do not design a logo; use a neutral wordmark placeholder that reads "JAYS (working name)". Use only free fonts and icons with licences that allow commercial use (for example Inter, IBM Plex Sans Arabic, Noto Sans Arabic; an open-source icon set). Define every brand value as a token so it can change in one place.

**Arabic and English.** Design every key screen in both. Arabic is right to left with mirrored layout and directional icons; numbers, order references, SKUs, emails and Latin brand names stay left to right. Allow for text length differences. Use the Arabic labels from the screenshots.

**Accessibility.** WCAG 2.1 AA: 4.5 : 1 text contrast, 3 : 1 for icons and borders, visible focus, 44 pt touch targets, layouts that survive 200% text, no colour-only status, reduced motion.

**Layouts.** Customer: phone first (390 × 844), plus a tablet and desktop web layout. Business portal: laptop first (1440), plus tablet and phone, with a compact navigation for the long tab row and card versions of busy tables on phones. Admin console: desktop first, plus tablet, with the menu items grouped (Verification, Catalogue, Activity, Finance, Customer care, Platform).

**Functional references only.** Boutiqaat (shopping) and Fresha (booking) show how such products behave. Do not copy their layouts, icons, illustrations, wording or branding.

**Platforms and what they mean for design.** Only Claude, ChatGPT, Vercel, GitHub and Render are used (ADR-0041). So: payments are **simulated** for now (design the payment step so a regulated provider's card field can be added later, and keep the simulated notice visible); notifications live **in the app** (inbox, business Alerts), with no email or push; sign-up and password codes come **from support** (design that message clearly); "near me" is a **distance-sorted list**, not a map.

**Known gaps to design for.** Read `13-gaps.md`. In particular: the customer tab bars (the requirement asks for Search and Saved tabs; categories, brands, venues near me and saved venues exist as screens); upload states that include "scanning" and "refused"; promotion codes at checkout and booking with their refusal messages; the new business Promotions, Clients, Alerts and Settings and the admin Customers, Campaigns and Promotion codes screens.

**Deliverables, in this order.**

1. Two or three visual directions shown on the same five screens: C-01 Welcome and mode gateway, C-05 Product detail, C-12 Book a service, B-04 Business gateway, A-06 Business review; each in English and Arabic.
2. After the founder picks a direction: a component library (tokens, buttons, fields, chips, cards, badges, tables, tabs and switches, banners, empty and error states, dialogs) in both directions, covering everything listed in 16-design-system-requirements.md.
3. All P1 screens (listed in `06-screen-inventory.md`), then P2, then P3, with their states and layouts.
4. Clickable prototypes of the journeys J01, J02, J03, J06, J07 and J08 (`05-journeys.md`).
5. A short note per screen of anything that changes behaviour, so it can be checked against the code.

Do not start building in code. The founder approves the visual design first.
