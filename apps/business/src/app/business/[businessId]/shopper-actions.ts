'use server';

import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../lib/api';

const UUID = /^[0-9a-f-]{36}$/i;

function target(f: FormData) {
  const id = String(f.get('businessId') ?? '');
  if (!UUID.test(id)) redirect('/business/gateway');
  return { id, path: `/business/${id}/shopper` };
}

async function run(path: string, work: () => Promise<string>) {
  let done: string;
  try {
    done = await work();
  } catch (error) {
    const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
    redirect(`${path}?error=${encodeURIComponent(code)}`);
  }
  redirect(`${path}?done=${done}`);
}

const text = (f: FormData, name: string) => String(f.get(name) ?? '').trim();

/** AED amount typed by the shopper, as integer fils; NaN when it is not a valid amount. */
const fils = (f: FormData, name: string) => {
  const raw = text(f, name);
  if (raw === '') return 0;
  return /^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : Number.NaN;
};

/** Owner: apply (or reapply) as a personal shopper. An admin approves. */
export async function saveShopperProfile(f: FormData) {
  const { id, path } = target(f);
  const emirates = f
    .getAll('emirates')
    .map(String)
    .filter((e) => /^[A-Z]{2,3}$/.test(e));
  const specialties = text(f, 'specialties')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  await run(path, async () => {
    await (
      await serverApi()
    ).saveShopperProfile(id, {
      emirates,
      specialties,
      bio: { en: text(f, 'bioEn'), ar: text(f, 'bioAr') },
    });
    return 'applied';
  });
}

/** Owner: apply as a florist gift partner. */
export async function applyGiftPartner(f: FormData) {
  const { id, path } = target(f);
  await run(path, async () => {
    await (
      await serverApi()
    ).applyGiftPartner(id, { en: text(f, 'noteEn'), ar: text(f, 'noteAr') });
    return 'giftApplied';
  });
}

/** Quote for an open request. The fee and commissions come from the server's settings. */
export async function quoteRequest(f: FormData) {
  const { id, path } = target(f);
  const requestId = text(f, 'requestId');
  const goodsFils = fils(f, 'goods');
  const labourFils = fils(f, 'labour');
  const deliveryFils = fils(f, 'delivery');
  const arrangementFils = fils(f, 'arrangement');
  const florist = text(f, 'floristBusinessId');
  const note = text(f, 'note');
  if (
    !UUID.test(requestId) ||
    [goodsFils, labourFils, deliveryFils, arrangementFils].some(Number.isNaN)
  ) {
    redirect(`${path}?error=VALIDATION_FAILED`);
  }
  await run(path, async () => {
    await (
      await serverApi()
    ).quoteShoppingRequest(id, requestId, {
      goodsFils,
      labourFils,
      deliveryFils,
      arrangementFils,
      ...(UUID.test(florist) ? { floristBusinessId: florist } : {}),
      ...(note ? { note } : {}),
    });
    return 'quoted';
  });
}

export async function withdrawQuote(f: FormData) {
  const { id, path } = target(f);
  const quoteId = text(f, 'quoteId');
  if (!UUID.test(quoteId)) redirect(`${path}?error=VALIDATION_FAILED`);
  await run(path, async () => {
    await (await serverApi()).withdrawShoppingQuote(id, quoteId);
    return 'withdrawn';
  });
}
