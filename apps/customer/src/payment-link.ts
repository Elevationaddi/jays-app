/**
 * Links for the card payment page (ADR-0040). Phones open the customer web build's `/pay` page in
 * the browser, where Stripe's Payment Element collects the card. Everything the page needs travels
 * in the URL **fragment** (after `#`), which browsers never send to any server, so the payment's
 * client secret does not reach JAYS's or Vercel's request logs. JAYS never sees card details.
 */
export type PaymentKind = 'order' | 'booking';

export interface PaymentLink {
  clientSecret: string;
  kind: PaymentKind;
  id: string;
  amountFils: number;
  locale: 'en' | 'ar';
  /** Opened from the phone app: offer a button back to the app afterwards. */
  fromApp: boolean;
}

const CLIENT_SECRET = /^pi_[A-Za-z0-9]+_secret_[A-Za-z0-9]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function paymentPageUrl(webUrl: string, link: PaymentLink): string {
  const params = new URLSearchParams({
    cs: link.clientSecret,
    kind: link.kind,
    id: link.id,
    amount: String(link.amountFils),
    lang: link.locale,
    ...(link.fromApp ? { app: '1' } : {}),
  });
  return `${webUrl.replace(/\/+$/, '')}/pay#${params.toString()}`;
}

/** Reads `#cs=…&kind=…` back; anything malformed gives null, so a tampered link shows an error. */
export function parsePaymentFragment(hash: string): PaymentLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const clientSecret = params.get('cs') ?? '';
  const kind = params.get('kind');
  const id = params.get('id') ?? '';
  const amount = Number(params.get('amount'));
  const lang = params.get('lang');
  if (!CLIENT_SECRET.test(clientSecret)) return null;
  if (kind !== 'order' && kind !== 'booking') return null;
  if (!UUID.test(id)) return null;
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  return {
    clientSecret,
    kind,
    id,
    amountFils: amount,
    locale: lang === 'ar' ? 'ar' : 'en',
    fromApp: params.get('app') === '1',
  };
}

/** Where the page sends the person after paying: the order or appointment in the app. */
export function paymentReturnPath(link: Pick<PaymentLink, 'kind' | 'id'>): string {
  return link.kind === 'order' ? `/orders/${link.id}` : `/bookings/${link.id}`;
}

/**
 * The in-app link path of a URL opened from outside (`https://…/orders/<id>`,
 * `jays://orders/<id>`), for `actionForLink`. Null when there is no path.
 */
export function linkPathOf(url: string): string | null {
  const m = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*(\/[^?#]*)?/i.exec(url);
  if (!m) return null;
  // Custom schemes put the first segment in the host position: jays://orders/<id>.
  const custom = /^(?!https?:)[a-z][a-z0-9+.-]*:\/\/([^/?#]+)(\/[^?#]*)?/i.exec(url);
  if (custom?.[1]) return `/${custom[1]}${custom[2] ?? ''}`;
  return m[1] ?? null;
}
