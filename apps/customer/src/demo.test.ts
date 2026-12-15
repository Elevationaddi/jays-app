import { describe, expect, it } from 'vitest';
import { parseDemoFragment } from './demo';

describe('demo portal entry (ADR-0050)', () => {
  it('reads a one-time code from the fragment', () => {
    const code = 'a'.repeat(43);
    expect(parseDemoFragment(`#code=${code}`)).toEqual({ code, signOut: false, next: null });
  });

  it('reads the signed-out registration journey', () => {
    expect(parseDemoFragment('#signout=1&next=register')).toEqual({
      code: null,
      signOut: true,
      next: 'register',
    });
  });

  it('ignores anything else', () => {
    expect(parseDemoFragment('#code=short&next=elsewhere')).toEqual({
      code: null,
      signOut: false,
      next: null,
    });
  });
});
