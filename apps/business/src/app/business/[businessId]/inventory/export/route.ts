import { ApiClientError } from '@jays/api-client';
import { type NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { serverApi } from '../../../../../lib/api';

/** A spreadsheet cell: quoted, and text starting with = + - @ is prefixed so it is never run as a formula. */
function cell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** B-13 "Export CSV": every variant's stock, read from the API with the member's own session. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await params;
  try {
    const api = await serverApi();
    const rows: string[] = [
      [
        'Product',
        'Variant',
        'SKU',
        'On hand',
        'Held for orders',
        'Available',
        'Low-stock alert at',
        'Low stock',
        'Status',
      ]
        .map(cell)
        .join(','),
    ];
    let cursor: string | undefined;
    for (let page = 0; page < 50; page += 1) {
      const res = await api.inventory(businessId, { limit: 100, ...(cursor ? { cursor } : {}) });
      for (const i of res.items) {
        rows.push(
          [
            i.productTitle.en,
            i.variantName.en,
            i.sku,
            i.stockOnHand,
            i.stockReserved,
            i.stockAvailable,
            i.lowStockThreshold,
            i.lowStock ? 'yes' : 'no',
            i.status,
          ]
            .map(cell)
            .join(','),
        );
      }
      if (!res.nextCursor) break;
      cursor = res.nextCursor;
    }
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(`\ufeff${rows.join('\r\n')}\r\n`, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="inventory-${day}.csv"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    const code = error instanceof ApiClientError ? error.code : 'INTERNAL';
    return NextResponse.redirect(
      new URL(`/business/${businessId}/inventory?error=${encodeURIComponent(code)}`, request.url),
      { status: 303 },
    );
  }
}
