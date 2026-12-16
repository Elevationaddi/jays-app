import { ApiClientError } from '@jays/api-client';
import { notFound } from 'next/navigation';
import { ErrorAlert } from '../../../../components/ErrorAlert';
import { AssistedCodeForm } from '../../../../components/OnceForms';
import { PageHead } from '../../../../components/PageHead';
import { Shell } from '../../../../components/Shell';
import { requireAdmin } from '../../../../lib/admin';
import { translator } from '../../../../lib/i18n';
import { resetCustomerTwoFactor, restrictCustomer } from '../../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * One customer (ADR-0042): activity, consents, restriction (ends every session and blocks
 * sign-in; audited with a reason) and admin-assisted verification codes while the platform has
 * no email provider (ADR-0041).
 */
export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Search;
}) {
  const { userId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin(`/admin/customers/${userId}`);
  if (!admin.capabilities.includes('customers.view')) {
    return (
      <Shell locale={locale} admin={admin} current="customers">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  let c;
  try {
    c = await api.adminCustomer(userId);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) notFound();
    throw error;
  }
  const canManage = admin.capabilities.includes('customers.manage');
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const yes = (v: boolean) => (v ? tr('admin.customers.yes') : tr('admin.customers.no'));
  const purposes = [...new Set(c.openChallenges.map((o) => o.purpose))];
  return (
    <Shell locale={locale} admin={admin} current="customers">
      <PageHead
        back={{ href: '/admin/customers', label: tr('admin.customers.title') }}
        title={c.displayName ?? tr('admin.customers.noName')}
      />
      <ErrorAlert locale={locale} code={query['error']} />
      {query['saved'] ? (
        <div className="alert info" role="status">
          {tr('admin.customers.saved')}
        </div>
      ) : null}
      <section className="card">
        <dl className="grid2">
          <dt>{tr('auth.email')}</dt>
          <dd dir="ltr">{c.maskedEmail ?? '—'}</dd>
          <dt>{tr('admin.customers.phone')}</dt>
          <dd dir="ltr">{c.maskedPhone ?? '—'}</dd>
          <dt>{tr('promotions.status')}</dt>
          <dd>{tr(`admin.customers.status.${c.status}`)}</dd>
          <dt>{tr('admin.customers.joined')}</dt>
          <dd>{date.format(new Date(c.createdAt))}</dd>
          <dt>{tr('admin.customers.activity')}</dt>
          <dd>
            {tr('admin.customers.counts', {
              orders: c.orders,
              bookings: c.bookings,
              tickets: c.tickets,
              reviews: c.reviews,
            })}
          </dd>
          <dt>{tr('admin.customers.marketing')}</dt>
          <dd>
            {tr('admin.customers.consents', {
              email: yes(c.marketing.email),
              sms: yes(c.marketing.sms),
              push: yes(c.marketing.push),
            })}
          </dd>
          {c.deletionRequested ? (
            <>
              <dt>{tr('admin.customers.deletion')}</dt>
              <dd>{tr('admin.customers.deletionRequested')}</dd>
            </>
          ) : null}
          <dt>{tr('admin.customers.twoFactor')}</dt>
          <dd>
            {c.twoFactorEnabled
              ? tr('admin.customers.twoFactorOn')
              : tr('admin.customers.twoFactorOff')}
          </dd>
          {c.restrictedReason ? (
            <>
              <dt>{tr('admin.customers.restrictedBecause')}</dt>
              <dd>
                {c.restrictedReason}
                {c.restrictedAt ? ` (${date.format(new Date(c.restrictedAt))})` : ''}
              </dd>
            </>
          ) : null}
        </dl>
      </section>
      {canManage && c.status !== 'deactivated' ? (
        <section className="card" aria-labelledby="restrict">
          <h2 id="restrict">
            {c.status === 'restricted'
              ? tr('admin.customers.reinstate')
              : tr('admin.customers.restrict')}
          </h2>
          <p className="muted">
            {c.status === 'restricted'
              ? tr('admin.customers.reinstateHint')
              : tr('admin.customers.restrictHint')}
          </p>
          <form action={restrictCustomer}>
            <input type="hidden" name="userId" value={c.id} />
            <input
              type="hidden"
              name="restricted"
              value={c.status === 'restricted' ? 'false' : 'true'}
            />
            <div className="field">
              <label htmlFor="reason">{tr('admin.security.reason')}</label>
              <input id="reason" name="reason" required minLength={5} maxLength={1000} />
            </div>
            <button className={c.status === 'restricted' ? 'btn' : 'btn danger'} type="submit">
              {c.status === 'restricted'
                ? tr('admin.customers.reinstate')
                : tr('admin.customers.restrict')}
            </button>
          </form>
        </section>
      ) : null}
      {canManage && c.twoFactorEnabled ? (
        <section className="card" aria-labelledby="two-factor">
          <h2 id="two-factor">{tr('admin.customers.twoFactorReset')}</h2>
          <p className="muted">{tr('admin.customers.twoFactorResetHelp')}</p>
          <form action={resetCustomerTwoFactor}>
            <input type="hidden" name="userId" value={c.id} />
            <div className="field">
              <label htmlFor="tf-reason">{tr('admin.security.reason')}</label>
              <input id="tf-reason" name="reason" required minLength={5} maxLength={1000} />
            </div>
            <button className="btn danger" type="submit">
              {tr('admin.customers.twoFactorReset')}
            </button>
          </form>
        </section>
      ) : null}
      {canManage ? (
        <section className="card" aria-labelledby="assisted">
          <h2 id="assisted">{tr('admin.customers.assisted')}</h2>
          <p className="muted">{tr('admin.customers.assistedHint')}</p>
          {purposes.length === 0 ? (
            <p className="muted">{tr('admin.customers.noOpenCodes')}</p>
          ) : (
            <>
              <ul>
                {c.openChallenges.map((o, i) => (
                  <li key={i}>
                    {tr(`admin.customers.purpose.${o.purpose}`)} ·{' '}
                    {tr('admin.customers.openUntil', { time: date.format(new Date(o.expiresAt)) })}
                  </li>
                ))}
              </ul>
              <AssistedCodeForm locale={locale} userId={c.id} purposes={purposes} />
            </>
          )}
        </section>
      ) : null}
    </Shell>
  );
}
