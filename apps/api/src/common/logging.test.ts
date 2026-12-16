import { Writable } from 'node:stream';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { REDACT_PATHS, redactUrl, serializeRequest } from './logging.js';

describe('log redaction (phase 11)', () => {
  it('never writes credentials, cart tokens or webhook signatures', () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, done) {
        lines.push(String(chunk));
        done();
      },
    });
    const log = pino({ redact: { paths: REDACT_PATHS, censor: '[redacted]' } }, sink);
    const secrets = {
      authorization: 'Bearer fictional-access-token',
      cookie: 'session=fictional',
      'x-cart-token': 'fictional-cart-token-123',
      'stripe-signature': 't=1,v1=fictionalsignature',
      'x-psp-signature': 'fictional-mock-signature',
    };
    log.info({ req: { headers: secrets }, body: { password: 'Fictional-Passw0rd' } }, 'request');
    const out = lines.join('');
    for (const value of [...Object.values(secrets), 'Fictional-Passw0rd']) {
      expect(out).not.toContain(value);
    }
    expect(out).toContain('[redacted]');
  });
});

describe('signed URL redaction', () => {
  it('removes the token from signed storage URLs and secret query parameters', () => {
    expect(redactUrl('/v1/storage/objects/eyJhbGciOi.fictional.sig')).toBe(
      '/v1/storage/objects/[redacted]',
    );
    expect(redactUrl('/v1/unsubscribe?token=fictional.token&lang=ar')).toBe(
      '/v1/unsubscribe?token=[redacted]&lang=ar',
    );
    expect(
      redactUrl('/storage/v1/object/upload/sign/jays-files/a.png?token=fictional-supabase-token'),
    ).toBe('/storage/v1/object/upload/sign/jays-files/a.png?token=[redacted]');
    expect(redactUrl('/v1/products?q=oud&cursor=abc')).toBe('/v1/products?q=oud&cursor=abc');
  });

  it('cleans the request the HTTP logger writes', () => {
    const req = serializeRequest({
      url: '/v1/storage/objects/fictional-signed-token?download=1',
      query: { download: '1' },
      params: { splat: ['storage', 'objects', 'fictional-signed-token'] as unknown },
    });
    const out = JSON.stringify(req);
    expect(out).not.toContain('fictional-signed-token');
    const unsub = serializeRequest({
      url: '/v1/unsubscribe?token=abc.def',
      query: { token: 'abc.def' },
    });
    expect(JSON.stringify(unsub)).not.toContain('abc.def');
  });

  it('never changes the live request it is given', () => {
    // pino-http hands the serializer the live query and params objects; the controller reads them
    // after any log line written during the request.
    const query = { code: 'HOSTED-ABC123', businessId: 'b1' };
    const headers = { 'user-agent': 'fictional-agent', authorization: 'Bearer fictional' };
    const live = { url: '/v1/promo-codes/check?code=HOSTED-ABC123', query, headers };
    const out = serializeRequest(live);
    expect(out.query).toEqual({ code: '[redacted]', businessId: 'b1' });
    expect(live.query).toBe(query);
    expect(query.code).toBe('HOSTED-ABC123');
    expect(live.url).toBe('/v1/promo-codes/check?code=HOSTED-ABC123');
    expect(live.headers).toBe(headers);
    expect(headers.authorization).toBe('Bearer fictional');
  });

  it('redacts the staging access header', () => {
    expect(REDACT_PATHS).toContain('req.headers["x-staging-access"]');
  });

  it('keeps only an allowlist of request headers', () => {
    const req = serializeRequest({
      url: '/v1/staging/demo-portal/reset',
      headers: {
        'user-agent': 'fictional-agent',
        'x-demo-portal-secret': 'fictional-portal-secret',
        'x-demo-portal-session': 'fictional-portal-session',
        'x-vercel-oidc-token': 'fictional.oidc.token',
        'x-vercel-proxy-signature': 'Bearer fictional-signature',
        forwarded: 'for=1.2.3.4;sig=fictional-forwarded-sig',
        'x-staging-access': 'fictional-staging-token',
      },
    });
    const out = JSON.stringify(req);
    for (const value of [
      'fictional-portal-secret',
      'fictional-portal-session',
      'fictional.oidc.token',
      'fictional-signature',
      'fictional-forwarded-sig',
      'fictional-staging-token',
    ]) {
      expect(out).not.toContain(value);
    }
    expect(req.headers).toEqual({ 'user-agent': 'fictional-agent' });
  });
});
