import type { Db } from '@jays/db';
import { describe, expect, it } from 'vitest';
import { allocationTransaction } from './booking-shared.js';

function fakeDb(failures: unknown[]) {
  let calls = 0;
  const db = {
    transaction: () => ({
      execute: async (fn: (trx: unknown) => Promise<unknown>) => {
        calls++;
        const failure = failures.shift();
        if (failure) throw failure;
        return fn({});
      },
    }),
  } as unknown as Db;
  return { db, calls: () => calls };
}

const pgError = (code: string) => Object.assign(new Error(code), { code });

describe('allocationTransaction', () => {
  it('retries a deadlock victim and returns the retry result', async () => {
    const { db, calls } = fakeDb([pgError('40P01')]);
    await expect(allocationTransaction(db, async () => 'ok')).resolves.toBe('ok');
    expect(calls()).toBe(2);
  });

  it('gives up after the last attempt', async () => {
    const { db, calls } = fakeDb([pgError('40P01'), pgError('40P01'), pgError('40P01')]);
    await expect(allocationTransaction(db, async () => 'ok')).rejects.toMatchObject({
      code: '40P01',
    });
    expect(calls()).toBe(3);
  });

  it('does not retry other errors', async () => {
    const { db, calls } = fakeDb([pgError('23505')]);
    await expect(allocationTransaction(db, async () => 'ok')).rejects.toMatchObject({
      code: '23505',
    });
    expect(calls()).toBe(1);
  });
});
