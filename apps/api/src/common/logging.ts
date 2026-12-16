import type { Params } from 'nestjs-pino';
import { REQUEST_ID_HEADER } from '@jays/contracts';
import type { ApiEnv } from '../config.js';
import { resolveRequestId } from './request-id.js';

/**
 * Structured JSON logs with a request id on every line. Credentials, cookies and payment fields are
 * redacted before they are written (docs/09-security-testing.md).
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["idempotency-key"]',
  // A guest cart token is a bearer secret for that cart.
  'req.headers["x-cart-token"]',
  'req.headers["stripe-signature"]',
  'req.headers["x-psp-signature"]',
  // Private staging access token (ADR-0035).
  'req.headers["x-staging-access"]',
  // Demo portal secret and operator session (ADR-0050).
  'req.headers["x-demo-portal-secret"]',
  'req.headers["x-demo-portal-session"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.otp',
  '*.token',
  '*.refreshToken',
  '*.accessToken',
  '*.secret',
  '*.cardNumber',
  '*.cvv',
];

/** Query parameters that carry a secret: signed-URL tokens and signatures, unsubscribe tokens. */
const SECRET_QUERY =
  /^(token|signature|sig|code|key|x-amz-signature|x-amz-credential|x-amz-security-token)$/i;

/**
 * Removes secrets from a URL before it is logged: the token in a signed storage URL
 * (/v1/storage/objects/<token>) and secret query parameters such as ?token= (signed URLs,
 * unsubscribe links). Anyone holding such a URL could read or write the file until it expires.
 */
export function redactUrl(url: string): string {
  const [path = '', query] = url.split('?', 2);
  const safePath = path.replace(/(\/storage\/objects\/)[^/]+/, '$1[redacted]');
  if (query === undefined) return safePath;
  const safeQuery = query
    .split('&')
    .map((pair) => {
      const [name = '', value] = pair.split('=', 2);
      return value !== undefined && SECRET_QUERY.test(decodeURIComponent(name))
        ? `${name}=[redacted]`
        : pair;
    })
    .join('&');
  return `${safePath}?${safeQuery}`;
}

/**
 * The only request headers the HTTP logger keeps. Everything else is dropped rather than
 * redacted: platform headers carry signed tokens (x-vercel-oidc-token, x-vercel-proxy-signature,
 * forwarded) and new secret headers must never reach the logs by default. Dropping them also keeps
 * each line short enough for the hosting log viewer, which cuts long lines.
 */
export const LOGGED_HEADERS = [
  'user-agent',
  'content-type',
  'content-length',
  'accept-language',
  'origin',
  'x-request-id',
  'x-vercel-id',
] as const;

interface SerializedRequest {
  url?: string;
  headers?: Record<string, unknown>;
  query?: Record<string, unknown>;
  params?: Record<string, unknown>;
}

/**
 * pino-http request serializer: the URL, parsed query and route params without secrets.
 *
 * Returns a new object and never writes to `req`: the serializer is handed the live request's
 * headers, query and params, and any log line written while the request runs would otherwise
 * hand the controller "[redacted]" instead of the caller's ?code= or ?token= (seen on hosted
 * staging as GET /promo-codes/check answering NOT_FOUND).
 */
export function serializeRequest<T extends SerializedRequest>(req: T): T {
  const out = { ...req };
  if (typeof req.url === 'string') out.url = redactUrl(req.url);
  if (req.headers && typeof req.headers === 'object') {
    const kept: Record<string, unknown> = {};
    for (const name of LOGGED_HEADERS) {
      if (req.headers[name] !== undefined) kept[name] = req.headers[name];
    }
    out.headers = kept;
  }
  // Route params of the storage route hold the signed token under a wildcard or "token".
  const storage = req.url?.includes('/storage/objects/') ?? false;
  for (const key of ['query', 'params'] as const) {
    const bag = req[key];
    if (!bag || typeof bag !== 'object') continue;
    const copy: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(bag)) {
      copy[name] = SECRET_QUERY.test(name) || (key === 'params' && storage) ? '[redacted]' : value;
    }
    out[key] = copy;
  }
  return out;
}

export function loggerParams(env: Pick<ApiEnv, 'LOG_LEVEL' | 'APP_ENV'>): Params {
  return {
    pinoHttp: {
      level: env.APP_ENV === 'test' && !process.env['TEST_LOGS'] ? 'silent' : env.LOG_LEVEL,
      redact: { paths: REDACT_PATHS, censor: '[redacted]' },
      serializers: { req: serializeRequest },
      genReqId: (req, res) => {
        const id = resolveRequestId(req);
        res.setHeader(REQUEST_ID_HEADER, id);
        return id;
      },
      customProps: () => ({ service: 'api' }),
    },
  };
}
