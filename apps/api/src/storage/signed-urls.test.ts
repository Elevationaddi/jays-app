import { describe, expect, it } from 'vitest';
import { cacheSecondsFor, IMAGE_URL_WINDOW_SECONDS, UrlSigner } from './signed-urls.js';

const signer = new UrlSigner('test-secret-test-secret-test-secret', 'https://api.example.test');
const token = (url: string) => url.split('/storage/objects/')[1] as string;

describe('signed download URLs', () => {
  const now = new Date('2026-12-03T10:07:00Z');
  const in5 = Math.floor(now.getTime() / 1000) + 300;

  it('gives the same image URL to every request in the same hour, so it can be cached', () => {
    const a = signer.sign({
      k: 'media/11111111-1111-1111-1111-111111111111/11111111-1111-1111-1111-111111111111.jpg',
      m: 'GET',
      e: in5,
      d: 'inline',
    });
    const b = signer.sign({
      k: 'media/11111111-1111-1111-1111-111111111111/11111111-1111-1111-1111-111111111111.jpg',
      m: 'GET',
      e: in5 + 600,
      d: 'inline',
    });
    expect(a).toBe(b);
    const claims = signer.verify(token(a), now);
    expect(claims?.e).toBe(Math.ceil(in5 / IMAGE_URL_WINDOW_SECONDS) * IMAGE_URL_WINDOW_SECONDS);
    // Still valid for at least the requested five minutes, and never more than an hour more.
    expect(claims!.e).toBeGreaterThanOrEqual(in5);
    expect(claims!.e - in5).toBeLessThan(IMAGE_URL_WINDOW_SECONDS);
    expect(cacheSecondsFor(claims!, now)).toBe(claims!.e - Math.floor(now.getTime() / 1000));
  });

  it('keeps the exact short expiry for private documents and never caches them', () => {
    const url = signer.sign({
      k: 'private/11111111-1111-1111-1111-111111111111/11111111-1111-1111-1111-111111111111.pdf',
      m: 'GET',
      e: in5,
      d: 'attachment',
    });
    const claims = signer.verify(token(url), now);
    expect(claims?.e).toBe(in5);
    expect(cacheSecondsFor(claims!, now)).toBe(0);
    expect(signer.verify(token(url), new Date((in5 + 1) * 1000))).toBeNull();
  });

  it('keeps the exact expiry for uploads', () => {
    const url = signer.sign({
      k: 'media/11111111-1111-1111-1111-111111111111/11111111-1111-1111-1111-111111111111.jpg',
      m: 'PUT',
      e: in5,
      ct: 'image/jpeg',
      max: 10,
    });
    expect(signer.verify(token(url), now)?.e).toBe(in5);
  });

  it('never lets a cache keep an image past its URL expiry', () => {
    const late = new Date('2026-12-03T10:59:30Z');
    expect(
      cacheSecondsFor(
        {
          k: 'media/11111111-1111-1111-1111-111111111111/11111111-1111-1111-1111-111111111111.jpg',
          m: 'GET',
          e: Math.floor(late.getTime() / 1000) + 30,
        },
        late,
      ),
    ).toBe(30);
  });
});
