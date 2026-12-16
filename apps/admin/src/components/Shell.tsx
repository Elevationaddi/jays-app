import type { AdminView } from '@jays/contracts';
import { t, type Locale } from '@jays/i18n';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { serverApi } from '../lib/api';
import { setLanguage, signOut } from './actions';
import { DrawerShell } from './DrawerShell';

/** Menu groups of the approved design (ADR-0047). Every key belongs to exactly one group. */
const GROUPS = [
  ['overview', ['dashboard', 'analytics', 'alerts']],
  [
    'marketplace',
    [
      'businesses',
      'homeServices',
      'products',
      'services',
      'content',
      'featured',
      'campaigns',
      'promotions',
    ],
  ],
  ['operations', ['bookings', 'orders', 'customers', 'operations']],
  ['finance', ['finance', 'monetization', 'pilot']],
  ['support', ['support', 'reviews', 'notifications']],
  ['settings', ['settings', 'legal', 'security']],
] as const;

/**
 * Admin layout: grouped light side menu, a toolbar and the content; below 1280 px the menu becomes
 * a drawer. Only implemented modules are links and each is shown only for the admin's role
 * (capabilities). The Alerts link carries this admin's unread count (ADR-0043).
 */
export async function Shell({
  locale,
  admin,
  current,
  children,
}: {
  locale: Locale;
  admin: AdminView;
  current:
    | 'dashboard'
    | 'analytics'
    | 'businesses'
    | 'products'
    | 'services'
    | 'homeServices'
    | 'bookings'
    | 'finance'
    | 'pilot'
    | 'monetization'
    | 'orders'
    | 'reviews'
    | 'support'
    | 'notifications'
    | 'content'
    | 'operations'
    | 'legal'
    | 'customers'
    | 'campaigns'
    | 'promotions'
    | 'featured'
    | 'alerts'
    | 'settings'
    | 'security';
  children: ReactNode;
}) {
  const unread = await (
    await serverApi()
  )
    .adminAlerts({ limit: 1, unread: 'true' })
    .then((p) => p.unread)
    .catch(() => 0);
  const items = [
    {
      key: 'dashboard',
      href: '/admin/dashboard',
      label: t(locale, 'admin.nav.dashboard'),
      show: true,
    },
    {
      key: 'analytics',
      href: '/admin/analytics',
      label: t(locale, 'admin.nav.analytics'),
      show: admin.capabilities.includes('orders.view'),
    },
    {
      key: 'alerts',
      href: '/admin/alerts',
      label: t(locale, 'admin.nav.alerts'),
      count: unread > 0 ? unread : undefined,
      accessibleLabel: unread > 0 ? t(locale, 'admin.nav.alertsUnread', { n: unread }) : undefined,
      show: true,
    },
    {
      key: 'businesses',
      href: '/admin/businesses',
      label: t(locale, 'admin.nav.businesses'),
      show: admin.capabilities.includes('businesses.view'),
    },
    {
      key: 'products',
      href: '/admin/products',
      label: t(locale, 'admin.nav.products'),
      show: admin.capabilities.includes('products.view'),
    },
    {
      key: 'services',
      href: '/admin/services',
      label: t(locale, 'admin.nav.services'),
      show: admin.capabilities.includes('services.takedown'),
    },
    {
      key: 'homeServices',
      href: '/admin/home-services',
      label: t(locale, 'admin.nav.homeServices'),
      show: admin.capabilities.includes('businesses.view'),
    },
    {
      key: 'bookings',
      href: '/admin/bookings',
      label: t(locale, 'admin.nav.bookings'),
      show: admin.capabilities.includes('bookings.view'),
    },
    {
      key: 'orders',
      href: '/admin/orders',
      label: t(locale, 'admin.nav.orders'),
      show: admin.capabilities.includes('orders.view'),
    },
    {
      key: 'customers',
      href: '/admin/customers',
      label: t(locale, 'admin.nav.customers'),
      show: admin.capabilities.includes('customers.view'),
    },
    {
      key: 'campaigns',
      href: '/admin/campaigns',
      label: t(locale, 'admin.nav.campaigns'),
      show: admin.capabilities.includes('promotions.manage'),
    },
    {
      key: 'promotions',
      href: '/admin/promotions',
      label: t(locale, 'admin.nav.promotions'),
      show: admin.capabilities.includes('promotions.manage'),
    },
    {
      key: 'featured',
      href: '/admin/featured',
      label: t(locale, 'admin.nav.featured'),
      show: admin.capabilities.includes('promotions.manage'),
    },
    {
      key: 'support',
      href: '/admin/support',
      label: t(locale, 'admin.nav.support'),
      show: admin.capabilities.includes('support.handle'),
    },
    {
      key: 'reviews',
      href: '/admin/reviews',
      label: t(locale, 'admin.nav.reviews'),
      show: admin.capabilities.includes('reviews.moderate'),
    },
    {
      key: 'notifications',
      href: '/admin/notifications',
      label: t(locale, 'admin.nav.notifications'),
      show: admin.capabilities.includes('notifications.manage'),
    },
    {
      key: 'finance',
      href: '/admin/finance',
      label: t(locale, 'admin.nav.finance'),
      show: admin.capabilities.includes('finance.view'),
    },
    {
      key: 'monetization',
      href: '/admin/monetization',
      label: t(locale, 'admin.nav.monetization'),
      show: admin.capabilities.includes('finance.view'),
    },
    {
      key: 'pilot',
      href: '/admin/pilot',
      label: t(locale, 'admin.nav.pilot'),
      show: admin.capabilities.includes('finance.view'),
    },
    {
      key: 'content',
      href: '/admin/content',
      label: t(locale, 'admin.nav.content'),
      show: admin.capabilities.includes('taxonomy.manage'),
    },
    {
      key: 'operations',
      href: '/admin/operations',
      label: t(locale, 'admin.nav.operations'),
      show: admin.capabilities.includes('operations.manage'),
    },
    {
      key: 'legal',
      href: '/admin/legal',
      label: t(locale, 'admin.nav.legal'),
      show: admin.capabilities.includes('legal.manage'),
    },
    {
      key: 'settings',
      href: '/admin/settings',
      label: t(locale, 'admin.nav.settings'),
      show:
        admin.capabilities.includes('operations.manage') ||
        admin.capabilities.includes('incidents.manage') ||
        admin.capabilities.includes('customers.manage'),
    },
    {
      key: 'security',
      href: '/admin/security',
      label: t(locale, 'admin.nav.security'),
      show:
        admin.capabilities.includes('admins.manage') || admin.capabilities.includes('audit.view'),
    },
  ];
  const visible = items.filter((i) => i.show);
  return (
    <DrawerShell
      tone="light"
      menuLabel={t(locale, 'nav.menu')}
      closeLabel={t(locale, 'nav.menu.close')}
      topbar={
        <Link href="/admin/dashboard" className="wordmark" style={{ fontSize: '1.25rem' }}>
          {t(locale, 'app.name')}
        </Link>
      }
      nav={
        <>
          <div className="sidenav-head">
            <Link href="/admin/dashboard" className="wordmark">
              {t(locale, 'app.name')}
            </Link>
            <small>{t(locale, 'surface.admin')}</small>
          </div>
          <nav aria-label={t(locale, 'admin.nav.label')}>
            {GROUPS.map(([group, keys]) => {
              const links = visible.filter((i) => (keys as readonly string[]).includes(i.key));
              if (links.length === 0) return null;
              return (
                <div key={group}>
                  <p className="sidenav-group">{t(locale, `admin.nav.group.${group}`)}</p>
                  <ul>
                    {links.map((i) => (
                      <li key={i.key}>
                        <Link
                          className="sidenav-link"
                          href={i.href}
                          aria-current={current === i.key ? 'page' : undefined}
                          aria-label={'accessibleLabel' in i ? i.accessibleLabel : undefined}
                        >
                          <span>{i.label}</span>
                          {'count' in i && i.count ? (
                            <span className="sidenav-count" aria-hidden="true">
                              {i.count}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </nav>
        </>
      }
    >
      <div className="admin-toolbar">
        <span className="muted admin-toolbar-name">{admin.displayName}</span>
        <form action={setLanguage}>
          <input type="hidden" name="lang" value={locale === 'ar' ? 'en' : 'ar'} />
          <input type="hidden" name="returnTo" value={`/admin/${current}`} />
          <button className="btn ghost" type="submit">
            {/* Speech-input users say the visible word, so it stays in the name (WCAG 2.5.3). */}
            <span className="sr-only">{t(locale, 'language.label')}: </span>
            <span lang={locale === 'ar' ? 'en' : 'ar'}>{t(locale, 'language.switch')}</span>
          </button>
        </form>
        <form action={signOut}>
          <button className="btn secondary" type="submit">
            {t(locale, 'common.signOut')}
          </button>
        </form>
      </div>
      <main className="page admin-main">{children}</main>
    </DrawerShell>
  );
}
