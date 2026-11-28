# 9. Responsive behaviour

## Reference sizes

| App             | Design first for                                   | Must also work on                                                                                     |
| --------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Customer app    | Phone, 360 to 430 px wide (screenshots: 390 × 844) | Small phones (360 px) with large text; tablets and the web preview (today: the phone column, centred) |
| Business portal | Laptop, 1280 to 1440 px                            | Tablet (768 px) and phone (360 to 430 px): owners check orders and bookings on the go                 |
| Admin console   | Desktop, 1440 px                                   | Tablet (768 px); phone for urgent checks                                                              |

## Current rules (built and verified)

The automated audit opened every portal screen at 1440 px and 390 px in both languages (248 page views). After this round's fixes, **no page scrolls sideways at 390 px**.

Portals, at 800 px and below:

- The **Manage Products / Manage Services switch** and the **tab row** wrap onto more lines.
- **Two-column forms** (`.grid2`) become one column; key-value details (`.kv`) become one column.
- **Tables** scroll sideways inside their card (`.table-wrap` and `table` scroll; the page itself does not). Visually hidden labels in tables stay inside the scroller.
- **Admin side menu** becomes a scrolling row above the content; figures (`.stats`) stack.
- Cards, forms and sections can shrink below their content width (`min-width: 0`), and inputs never exceed their container.

Customer app:

- One column at every size; the tab bar is fixed at the bottom; content scrolls.
- Text respects the system font size; buttons are at least 44 pt high.

## What the design should add

- **Customer:** a tablet and desktop layout for the web (for example two or three product columns, a side filter panel on search, a two-column product page).
- **Business portal on phones:** a compact navigation (the tab row is long), card versions of the busiest tables (orders, bookings, inventory) instead of sideways scrolling.
- **Admin on tablets:** a collapsible grouped menu instead of the scrolling row.
- **Calendar (B-19):** a day view that works on a phone; staff lanes on wider screens (docs/08-design.md).

## Breakpoints to use

Keep the existing 800 px breakpoint for the portals (tablet portrait and below) unless the design proposes otherwise; add a 1200 px breakpoint for wide layouts if needed. Test at 360, 390, 768, 1024, 1280 and 1440 px, in English and Arabic, and with text at 200%.
