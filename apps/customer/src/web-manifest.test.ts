import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { webManifest } from '../scripts/web-manifest.mjs';

describe('web app manifest (A12)', () => {
  it('is installable as a standalone app and takes its name from app.json', () => {
    const m = webManifest({ expo: { name: 'Fictional' } }, []);
    expect(m).toMatchObject({ name: 'Fictional', display: 'standalone', start_url: '/' });
  });
});

describe('manifest link (QA F-BUG-020)', () => {
  it('sends cookies with the manifest request, so the protected staging site serves it', () => {
    const script = readFileSync(new URL('../scripts/web-postbuild.mjs', import.meta.url), 'utf8');
    expect(script).toContain(
      '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />',
    );
  });
});
