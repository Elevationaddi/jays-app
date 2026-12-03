import { describe, expect, it } from 'vitest';
import { webManifest } from '../scripts/web-manifest.mjs';

describe('web app manifest (A12)', () => {
  it('is installable as a standalone app and takes its name from app.json', () => {
    const m = webManifest({ expo: { name: 'Fictional' } }, []);
    expect(m).toMatchObject({ name: 'Fictional', display: 'standalone', start_url: '/' });
  });
});
