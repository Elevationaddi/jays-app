import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';
import { money } from '../finance/shared';
import { pausePromo } from '../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;
const STATUSES = ['active', 'paused', 'ended', 'all'] as const;

/**
 * Promotion moderation (ADR-0042): every business's codes. Operations can pause a misleading or
 * abusive code with a reason (shown to the business, audited); the business cannot resume it.
 */
export default async function PromotionsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/promotions');
  if (!admin.capabilities.includes('promotions.manage')) {
    return (
      <Shell locale={locale} admin={admin} current="promotions">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const status = (STATUSES as readonly string[]).includes(params['status'] ?? '')
    ? (params['status'] as (typeof STATUSES)[number])
    : 'active';
  const q = params['q']?.trim() || undefined;
  const page = await api.adminPromoCodes({ status, limit: 50, ...(q ? { q } : {}) });
  const back = `/admin/promotions?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  return (
    <Shell locale={locale} admin={admin} current="promotions">
      <PageHead title={tr('admin.promotions.title')} />
      <p className="muted">{tr('admin.promotions.intro')}</p>
      <ErrorAlert locale={locale} code={params['error']} />
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('admin.promotions.saved')}
        </div>
      ) : null}
      <form method="get" action="/admin/promotions" className="inline-form" role="search">
        <input type="hidden" name="status" value={status} />
        <label className="sr-only" htmlFor="q">
          {tr('promotions.code')}
        </label>
        <input
          id="q"
          name="q"
          dir="ltr"
          defaultValue={q ?? ''}
          maxLength={40}
          placeholder={tr('promotions.code')}
        />
        <button className="btn secondary">{tr('clients.find')}</button>
      </form>
      <nav className="seg-chips" aria-label={tr('promotions.status')}>
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/promotions?status=${s}`}
            aria-current={status === s ? 'page' : undefined}
          >
            {s === 'all' ? tr('admin.customers.status.all') : tr(`promotions.status.${s}`)}
          </Link>
        ))}
      </nav>
      {page.items.length === 0 ? <p className="muted">{tr('admin.promotions.empty')}</p> : null}
      <div className="stack">
        {page.items.map((p) => (
          <section key={p.id} className="card">
            <p className="meta">
              <strong dir="ltr">{p.code}</strong>
              <span>{p.businessName[locale]}</span>
              <span
                className={`badge ${p.status === 'active' ? 'active' : p.status === 'ended' ? 'archived' : 'pending_review'}`}
              >
                {tr(`promotions.status.${p.status}`)}
              </span>
              <span className="muted">
                {date.format(new Date(p.startsAt))} – {date.format(new Date(p.endsAt))}
              </span>
            </p>
            <p>
              {p.discountType === 'percent'
                ? tr('promo.percentOff', { value: p.discountValue })
                : tr('promo.amountOff', { amount: money(p.discountValue, locale) })}{' '}
              · {tr(`promotions.appliesTo.${p.appliesTo}`)} · {tr('promotions.usage')}:{' '}
              {p.usedCount}
              {p.usageLimit ? ` / ${p.usageLimit}` : ''} · {tr('promotions.given')}:{' '}
              {money(p.discountGivenFils, locale)}
            </p>
            {p.adminPausedReason ? (
              <p className="muted">
                {tr('promotions.adminPaused', { reason: p.adminPausedReason })}
              </p>
            ) : null}
            {p.status !== 'ended' ? (
              <form action={pausePromo} className="inline-form">
                <input type="hidden" name="promoId" value={p.id} />
                <input type="hidden" name="back" value={back} />
                <input type="hidden" name="paused" value={p.adminPausedReason ? 'false' : 'true'} />
                <label className="sr-only" htmlFor={`reason-${p.id}`}>
                  {tr('admin.security.reason')}
                </label>
                <input
                  id={`reason-${p.id}`}
                  name="reason"
                  required
                  minLength={5}
                  maxLength={1000}
                  placeholder={tr('admin.security.reason')}
                />
                <button className={p.adminPausedReason ? 'btn secondary' : 'btn danger'}>
                  {p.adminPausedReason ? tr('admin.promotions.lift') : tr('admin.promotions.pause')}
                </button>
              </form>
            ) : null}
          </section>
        ))}
      </div>
    </Shell>
  );
}
