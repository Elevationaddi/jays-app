import Link from 'next/link';
import { Workspace, loadBusiness, money } from '../../../../../components/Workspace';
import { serverApi } from '../../../../../lib/api';
import { translator } from '../../../../../lib/i18n';

/**
 * B-39 Promotion code history (ADR-0043): every use of one code, newest first. Customers are
 * shown by display name or masked contact; a use counts once paid or confirmed, is pending while
 * unpaid, and is released when the order or appointment hold fails, expires or is cancelled.
 */
export default async function PromoHistoryPage({
  params,
}: {
  params: Promise<{ businessId: string; promoId: string }>;
}) {
  const { businessId, promoId } = await params;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const path = `/business/${businessId}/promotions/${promoId}`;
  const frame = {
    locale,
    business,
    tab: 'promotions' as const,
    path,
    title: tr('promotions.historyTitle'),
  };
  if (!business.myCapabilities.includes('promotions.manage')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const api = await serverApi();
  const [codes, history] = await Promise.all([
    api.businessPromos(businessId),
    api.businessPromoRedemptions(businessId, promoId),
  ]);
  const code = codes.items.find((c) => c.id === promoId);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  return (
    <Workspace {...frame} intro={tr('promotions.historyIntro')}>
      <p>
        <Link href={`/business/${businessId}/promotions`}>← {tr('promotions.title')}</Link>
      </p>
      {code ? (
        <p>
          <strong dir="ltr">{code.code}</strong> ·{' '}
          {tr('promotions.historySummary', {
            used: code.usedCount,
            pending: code.reservedCount,
            given: money(code.discountGivenFils, locale),
          })}
        </p>
      ) : null}
      {history.items.length === 0 ? (
        <p className="muted">{tr('promotions.historyEmpty')}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{tr('promotions.historyWhen')}</th>
                <th scope="col">{tr('promotions.historyCustomer')}</th>
                <th scope="col">{tr('promotions.historyFor')}</th>
                <th scope="col">{tr('promotions.given')}</th>
                <th scope="col">{tr('promotions.status')}</th>
              </tr>
            </thead>
            <tbody>
              {history.items.map((r) => (
                <tr key={r.id}>
                  <td>{date.format(new Date(r.createdAt))}</td>
                  <td dir="auto">{r.customer}</td>
                  <td>
                    <Link
                      href={
                        r.kind === 'order'
                          ? `/business/${businessId}/orders/${r.referenceId}`
                          : `/business/${businessId}/calendar/${r.referenceId}`
                      }
                    >
                      {tr(`promotions.historyKind.${r.kind}`)}{' '}
                      {r.referenceId.slice(0, 8).toUpperCase()}
                    </Link>
                  </td>
                  <td>{money(r.discountFils, locale)}</td>
                  <td>
                    <span
                      className={`badge ${r.status === 'used' ? 'active' : r.status === 'released' ? 'archived' : 'pending_review'}`}
                    >
                      {tr(`promotions.historyStatus.${r.status}`)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Workspace>
  );
}
