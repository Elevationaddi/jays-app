'use server';

import { AD_PLACEMENT_KEYS, type BookAdInput } from '@jays/contracts';
import { ApiClientError } from '@jays/api-client';
import { redirect } from 'next/navigation';
import { serverApi } from '../../../lib/api';

const UUID = /^[0-9a-f-]{36}$/i;

function target(f: FormData) {
  const id = String(f.get('businessId') ?? '');
  if (!UUID.test(id)) redirect('/business/gateway');
  return { id, path: `/business/${id}/ads` };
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

const optionalId = (f: FormData, name: string) => {
  const v = String(f.get(name) ?? '');
  return UUID.test(v) ? v : undefined;
};

/** Books a placement; its invoice then waits for the (simulated) payment on this page. */
export async function bookAd(f: FormData) {
  const { id, path } = target(f);
  const placement = String(f.get('placement') ?? '');
  const startDate = String(f.get('startDate') ?? '');
  const units = Number(f.get('units') ?? '1');
  const emirate = String(f.get('emirateCode') ?? '');
  if (
    !(AD_PLACEMENT_KEYS as readonly string[]).includes(placement) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !Number.isInteger(units) ||
    units < 1 ||
    units > 12
  ) {
    redirect(`${path}?error=VALIDATION_FAILED`);
  }
  // Sponsored Recommendations: one product or service, sent as "product:<id>" or "service:<id>".
  const listing = /^(product|service):([0-9a-f-]{36})$/i.exec(String(f.get('listing') ?? ''));
  const text = (name: string) => String(f.get(name) ?? '').trim();
  const banner =
    placement === 'home_banner'
      ? {
          headline: { en: text('headlineEn'), ar: text('headlineAr') },
          body: { en: text('bodyEn'), ar: text('bodyAr') },
        }
      : undefined;
  const productId = listing?.[1] === 'product' ? listing[2] : optionalId(f, 'productId');
  const serviceId = listing?.[1] === 'service' ? listing[2] : optionalId(f, 'serviceId');
  const input: BookAdInput = {
    placement: placement as BookAdInput['placement'],
    startDate,
    units,
    ...(banner ? { banner } : {}),
    ...(productId ? { productId } : {}),
    ...(serviceId ? { serviceId } : {}),
    ...(optionalId(f, 'categoryId') ? { categoryId: optionalId(f, 'categoryId') } : {}),
    ...(/^[A-Z]{2,3}$/.test(emirate) ? { emirateCode: emirate } : {}),
  };
  await run(path, async () => {
    await (await serverApi()).bookAd(id, input);
    return placement === 'home_banner' ? 'bannerSent' : 'booked';
  });
}

/** Pays a placement invoice through the simulated payment system (staging only). */
export async function payAd(f: FormData) {
  const { id, path } = target(f);
  const invoiceId = String(f.get('invoiceId') ?? '');
  if (!UUID.test(invoiceId)) redirect(`${path}?error=VALIDATION_FAILED`);
  const outcome = f.get('outcome') === 'fail' ? ('fail' as const) : ('success' as const);
  await run(path, async () => {
    const api = await serverApi();
    const intent = await api.payBillingInvoice(id, invoiceId);
    await api.mockConfirmPayment(intent.intentId, intent.clientSecret, outcome);
    return outcome === 'fail' ? 'paymentFailed' : 'paid';
  });
}

export async function cancelAd(f: FormData) {
  const { id, path } = target(f);
  const bookingId = String(f.get('bookingId') ?? '');
  if (!UUID.test(bookingId)) redirect(`${path}?error=VALIDATION_FAILED`);
  await run(path, async () => {
    await (await serverApi()).cancelAd(id, bookingId);
    return 'canceled';
  });
}
