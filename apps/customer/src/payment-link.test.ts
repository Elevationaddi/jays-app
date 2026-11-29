import { describe, expect, it } from 'vitest';
import {
  linkPathOf,
  parsePaymentFragment,
  paymentPageUrl,
  paymentReturnPath,
} from './payment-link';

const link = {
  clientSecret: 'pi_3Abc123_secret_XyZ789',
  kind: 'order' as const,
  id: '6f1c2c8e-1d2a-4f7b-9a51-0b7a1e2f3c4d',
  amountFils: 12_500,
  locale: 'ar' as const,
  fromApp: true,
};

describe('payment page links (ADR-0040)', () => {
  it('puts everything in the fragment and reads it back', () => {
    const url = paymentPageUrl('https://staging.example/', link);
    expect(url.startsWith('https://staging.example/pay#')).toBe(true);
    expect(url.split('#')[0]).not.toContain('secret');
    expect(parsePaymentFragment(url.slice(url.indexOf('#')))).toEqual(link);
  });

  it('refuses tampered or incomplete fragments', () => {
    const good = new URL(paymentPageUrl('https://x.example', link)).hash;
    expect(parsePaymentFragment(good.replace('pi_3Abc123', 'evil<script>'))).toBeNull();
    expect(parsePaymentFragment(good.replace('kind=order', 'kind=refund'))).toBeNull();
    expect(parsePaymentFragment(good.replace('amount=12500', 'amount=-1'))).toBeNull();
    expect(parsePaymentFragment('#cs=pi_1_secret_2&kind=order&id=nope&amount=5')).toBeNull();
    expect(parsePaymentFragment('')).toBeNull();
  });

  it('defaults to English and to a browser visit', () => {
    const parsed = parsePaymentFragment(
      `#cs=pi_1_secret_2&kind=booking&id=${link.id}&amount=900&lang=fr`,
    );
    expect(parsed).toMatchObject({ locale: 'en', fromApp: false, kind: 'booking' });
  });

  it('returns to the order or the appointment', () => {
    expect(paymentReturnPath(link)).toBe(`/orders/${link.id}`);
    expect(paymentReturnPath({ kind: 'booking', id: link.id })).toBe(`/bookings/${link.id}`);
  });

  it('reads the path of web and app links', () => {
    expect(linkPathOf(`https://staging.example/orders/${link.id}`)).toBe(`/orders/${link.id}`);
    expect(linkPathOf(`jays://orders/${link.id}`)).toBe(`/orders/${link.id}`);
    expect(linkPathOf('https://staging.example')).toBeNull();
    expect(linkPathOf('not a url')).toBeNull();
  });
});
