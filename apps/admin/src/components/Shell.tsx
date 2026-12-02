import type { AdminView } from '@jays/contracts';
import { t, type Locale } from '@jays/i18n';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { serverApi } from '../lib/api';
import { TopBar } from './TopBar';

/**
 * Desktop admin layout: sidebar navigation and content. Only implemented modules are links. The
 * Alerts link carries this admin's unread count (ADR-0043).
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
    | 'businesses'
    | 'products'
    | 'services'
    | 'homeServices'
    | 'bookings'
    | 'finance'
    | 'pilot'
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
      key: 'alerts',
      href: '/admin/alerts',
      label:
        unread > 0
          ? t(locale, 'admin.nav.alertsUnread', { n: unread })
          : t(locale, 'admin.nav.alerts'),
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
  ] as const;
  return (
    <>
      <TopBar locale={locale} returnTo={`/admin/${current}`} signedIn name={admin.displayName} />
      <div className="admin-layout">
        <nav aria-label="Admin" className="admin-nav">
          <ul className="list" style={{ gap: 4 }}>
            {items
              .filter((i) => i.show)
              .map((i) => (
                <li key={i.key}>
                  <Link
                    className="btn ghost block"
                    style={{ justifyContent: 'flex-start' }}
                    href={i.href}
                    aria-current={current === i.key ? 'page' : undefined}
                  >
                    {i.label}
                  </Link>
                </li>
              ))}
          </ul>
        </nav>
        <main className="page admin-main">{children}</main>
      </div>
    </>
  );
}
