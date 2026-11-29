/**
 * Loads Stripe.js on the web (ADR-0040). Stripe requires it to be loaded from js.stripe.com, so it
 * is a script tag, not a bundled package: no dependency is added, and card fields live in Stripe's
 * own iframes, never in JAYS's pages or servers.
 */
export interface StripeElement {
  mount(node: HTMLElement): void;
  destroy(): void;
  on(event: 'ready' | 'change', handler: (e: { complete?: boolean }) => void): void;
}
export interface StripeElements {
  create(type: 'payment', options?: Record<string, unknown>): StripeElement;
}
export interface StripeError {
  type: string;
  message?: string;
}
export interface StripeInstance {
  elements(options: Record<string, unknown>): StripeElements;
  confirmPayment(options: {
    elements: StripeElements;
    redirect: 'if_required';
    confirmParams: { return_url: string };
  }): Promise<{ error?: StripeError; paymentIntent?: { status: string } }>;
}
type StripeFactory = (key: string, options?: Record<string, unknown>) => StripeInstance;

export const STRIPE_JS_URL = 'https://js.stripe.com/v3/';
let loading: Promise<StripeFactory> | null = null;

export function loadStripeJs(): Promise<StripeFactory> {
  const w = globalThis as unknown as { Stripe?: StripeFactory; document?: Document };
  if (w.Stripe) return Promise.resolve(w.Stripe);
  if (!w.document) return Promise.reject(new Error('Stripe.js needs a browser'));
  if (loading) return loading;
  loading = new Promise<StripeFactory>((resolve, reject) => {
    const script = w.document!.createElement('script');
    script.src = STRIPE_JS_URL;
    script.async = true;
    script.onload = () => (w.Stripe ? resolve(w.Stripe) : reject(new Error('Stripe.js missing')));
    script.onerror = () => {
      loading = null;
      reject(new Error('Stripe.js failed to load'));
    };
    w.document!.head.appendChild(script);
  });
  return loading;
}
