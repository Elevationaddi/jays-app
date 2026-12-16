/**
 * Accessible names for cards whose explicit label replaces their content. Speech-input users say
 * what they see, so each name follows the card's visible text in order (WCAG 2.5.3 label in name).
 */
const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(', ');

/** Hero banner: kicker, title, line and call to action, exactly as shown. */
export const heroLabel = (p: {
  kicker?: string | null;
  title: string;
  line?: string | null;
  link?: string | null;
}) => join([p.kicker, p.title, p.line, p.link]);

/** Product card: sold-out badge, brand, title, price, then the spoken was-price. */
export const productCardLabel = (p: {
  soldOut?: string | null;
  brand?: string;
  title: string;
  price: string;
  was?: string | null;
}) => join([p.soldOut, p.brand, p.title, p.price, p.was]);
