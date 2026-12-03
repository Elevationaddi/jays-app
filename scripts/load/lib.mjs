// Shared helpers for the concurrency scripts in this folder. Never prints credentials or tokens.
import { readFile } from 'node:fs/promises';

export const API = (process.env.API_URL ?? 'http://localhost:3000/v1').replace(/\/$/, '');

const headers = (token) => ({
  'content-type': 'application/json',
  ...(token ? { authorization: `Bearer ${token}` } : {}),
  // Private staging only: the Vercel protection bypass from the GitHub staging environment.
  ...(process.env.BYPASS_TOKEN ? { 'x-vercel-protection-bypass': process.env.BYPASS_TOKEN } : {}),
});

/** One API call; returns status, parsed JSON (or null) and the time taken. */
export async function call(method, path, { token, body, key } = {}) {
  const started = performance.now();
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...headers(token), ...(key ? { 'idempotency-key': key } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ms = performance.now() - started;
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, ms };
}

/** The fictional demo customers from the credentials file that demo:load writes (mode 0600). */
export async function demoCustomers() {
  const file = JSON.parse(
    await readFile(process.env.CREDENTIALS_FILE ?? 'demo-credentials.json', 'utf8'),
  );
  return (file.accounts ?? []).filter((a) => String(a.role).startsWith('customer'));
}

/** Signs in one demo customer; null when sign-in is refused. */
export async function signIn(customer) {
  const res = await call('POST', '/auth/login', {
    body: { identifier: customer.email, password: customer.password },
  });
  return res.status === 200 ? res.json.tokens.accessToken : null;
}

export function latency(results) {
  const times = results.map((r) => r.ms).sort((a, b) => a - b);
  const pct = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(p * times.length))]);
  return { p50: pct(0.5), p95: pct(0.95), max: Math.round(times.at(-1) ?? 0) };
}
