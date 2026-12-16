import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;
const STATUSES = ['all', 'active', 'pending_verification', 'restricted', 'deactivated'] as const;

/**
 * Customers (ADR-0042): find a customer by exact email or phone, name or id. Contacts are
 * masked in lists; the detail page shows activity counts, consents and restriction controls.
 */
export default async function CustomersPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/customers');
  if (!admin.capabilities.includes('customers.view')) {
    return (
      <Shell locale={locale} admin={admin} current="customers">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const status = (STATUSES as readonly string[]).includes(params['status'] ?? '')
    ? (params['status'] as (typeof STATUSES)[number])
    : 'all';
  const q = params['q']?.trim() || undefined;
  const page = await api.adminCustomers({
    status,
    limit: 30,
    ...(q ? { q } : {}),
    ...(params['cursor'] ? { cursor: params['cursor'] } : {}),
  });
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const base = `/admin/customers?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  return (
    <Shell locale={locale} admin={admin} current="customers">
      <PageHead title={tr('admin.customers.title')} />
      <p className="muted">{tr('admin.customers.intro')}</p>
      <ErrorAlert locale={locale} code={params['error']} />
      <form method="get" action="/admin/customers" className="inline-form" role="search">
        <input type="hidden" name="status" value={status} />
        <label className="sr-only" htmlFor="q">
          {tr('admin.customers.search')}
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q ?? ''}
          maxLength={254}
          placeholder={tr('admin.customers.search')}
        />
        <button className="btn secondary">{tr('clients.find')}</button>
      </form>
      <nav className="seg-chips" aria-label={tr('promotions.status')}>
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/customers?status=${s}${q ? `&q=${encodeURIComponent(q)}` : ''}`}
            aria-current={status === s ? 'page' : undefined}
          >
            {tr(`admin.customers.status.${s}`)}
          </Link>
        ))}
      </nav>
      {page.items.length === 0 ? <p className="muted">{tr('admin.customers.empty')}</p> : null}
      {page.items.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th scope="col">{tr('clients.name')}</th>
              <th scope="col">{tr('auth.email')}</th>
              <th scope="col">{tr('admin.customers.phone')}</th>
              <th scope="col">{tr('promotions.status')}</th>
              <th scope="col">{tr('admin.customers.joined')}</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link href={`/admin/customers/${c.id}`}>
                    {c.displayName ?? tr('admin.customers.noName')}
                  </Link>
                  {c.isDemo ? (
                    <span className="badge draft" style={{ marginInlineStart: 6 }}>
                      {tr('admin.customers.demo')}
                    </span>
                  ) : null}
                </td>
                <td dir="ltr">{c.maskedEmail ?? '—'}</td>
                <td dir="ltr">{c.maskedPhone ?? '—'}</td>
                <td>
                  <span
                    className={`badge ${c.status === 'active' ? 'active' : c.status === 'restricted' ? 'suspended' : 'draft'}`}
                  >
                    {tr(`admin.customers.status.${c.status}`)}
                  </span>
                </td>
                <td>{date.format(new Date(c.createdAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {page.nextCursor ? (
        <p>
          <Link href={`${base}&cursor=${encodeURIComponent(page.nextCursor)}`}>
            {tr('common.more')}
          </Link>
        </p>
      ) : null}
    </Shell>
  );
}
