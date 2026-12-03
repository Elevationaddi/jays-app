import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
const { APP_VERSION, crashReport, scrubText } = await import('./crash');

describe('crash reports (audit P1-7)', () => {
  it('match the app version in app.json', () => {
    const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')) as {
      expo: { version: string };
    };
    expect(APP_VERSION).toBe(appJson.expo.version);
  });

  it('carry no emails or phone numbers and stay within the API limits', () => {
    expect(scrubText('failed for fictional.person@example.com on +971 50 123 4567')).toBe(
      'failed for [email] on [number]',
    );
    const report = crashReport(new TypeError('x'.repeat(900)), 'cart');
    expect(report).toMatchObject({ app: 'customer', platform: 'web', route: 'cart' });
    expect(report.message.length).toBeLessThanOrEqual(500);
  });
});
