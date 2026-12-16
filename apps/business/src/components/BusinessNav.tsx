import type { BusinessView } from '@jays/contracts';
import { t, type Locale } from '@jays/i18n';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { setLanguage, signOut } from './actions';
import {
  MODE_TABS,
  WORKSPACE_MODE_COOKIE,
  resolveMode,
  type WorkspaceMode,
} from '../lib/workspace';

export type Tab =
  | 'gateway'
  | 'verification'
  | 'storefront'
  | 'products'
  | 'inventory'
  | 'delivery'
  | 'orders'
  | 'services'
  | 'staff'
  | 'calendar'
  | 'finance'
  | 'billing'
  | 'ads'
  | 'shopper'
  | 'returns'
  | 'reviews'
  | 'dashboard'
  | 'promotions'
  | 'clients'
  | 'settings'
  | 'notifications'
  | 'team'
  | 'waitlist'
  | 'account';

/** Shared tabs shown under "Account" at the end of the side nav; the rest of the shared tabs come first. */
const ACCOUNT_TABS: readonly Tab[] = ['notifications', 'settings', 'account'];

/**
 * Workspace navigation (JOIE side nav, ADR-0047). A business that runs both products and services
 * gets the "Manage Products | Manage Services" switch at the top; the nav then shows the shared
 * tabs, the tabs of the current mode in their own group, and account tabs. Tabs are shown only
 * for what the member's capabilities allow. Rendered inside the portal's DrawerShell.
 */
export async function BusinessNav({
  locale,
  business,
  current,
  returnTo,
}: {
  locale: Locale;
  business: Pick<BusinessView, 'id' | 'myCapabilities' | 'modes' | 'displayName'>;
  current: Tab;
  returnTo: string;
}) {
  const can = (c: BusinessView['myCapabilities'][number]) => business.myCapabilities.includes(c);
  const services = business.modes.services !== 'not_activated';
  const activated = (['shop', 'services'] as const).filter(
    (m) => business.modes[m] !== 'not_activated',
  );
  const preferred = (await cookies()).get(WORKSPACE_MODE_COOKIE)?.value;
  const mode: WorkspaceMode = resolveMode(current, business.modes, preferred);
  const other: WorkspaceMode = mode === 'shop' ? 'services' : 'shop';
  const hiddenTabs = activated.length === 2 || activated[0] === mode ? MODE_TABS[other] : [];
  const tabs: { key: Tab; href: string; label: string; show: boolean }[] = [
    {
      key: 'gateway',
      href: '/business/gateway',
      label: t(locale, 'business.nav.gateway'),
      show: true,
    },
    {
      key: 'dashboard',
      href: `/business/${business.id}/dashboard`,
      label: t(locale, 'business.nav.dashboard'),
      show: can('dashboard.view'),
    },
    {
      key: 'storefront',
      href: `/business/${business.id}/storefront`,
      label: t(locale, 'business.nav.storefront'),
      show: can('storefront.manage'),
    },
    {
      key: 'products',
      href: `/business/${business.id}/products`,
      label: t(locale, 'business.nav.products'),
      show: can('catalog.manage'),
    },
    {
      key: 'inventory',
      href: `/business/${business.id}/inventory`,
      label: t(locale, 'business.nav.inventory'),
      show: can('inventory.adjust'),
    },
    {
      key: 'delivery',
      href: `/business/${business.id}/delivery`,
      label: t(locale, 'business.nav.delivery'),
      show: can('storefront.manage'),
    },
    {
      key: 'orders',
      href: `/business/${business.id}/orders`,
      label: t(locale, 'business.nav.orders'),
      show: can('orders.fulfill'),
    },
    {
      key: 'returns',
      href: `/business/${business.id}/returns`,
      label: t(locale, 'business.nav.returns'),
      show: can('returns.manage'),
    },
    {
      key: 'reviews',
      href: `/business/${business.id}/reviews`,
      label: t(locale, 'business.nav.reviews'),
      show: can('reviews.respond'),
    },
    {
      key: 'calendar',
      href: `/business/${business.id}/calendar`,
      label: t(locale, 'business.nav.calendar'),
      show: services && (can('appointments.view_all') || can('appointments.view_own')),
    },
    {
      key: 'services',
      href: `/business/${business.id}/services`,
      label: t(locale, 'business.nav.services'),
      show: services && can('services.manage'),
    },
    {
      key: 'staff',
      href: `/business/${business.id}/staff`,
      label: t(locale, 'business.nav.staff'),
      show: services && (can('services.manage') || can('bookings.schedule')),
    },
    {
      key: 'waitlist',
      href: `/business/${business.id}/waitlist`,
      label: t(locale, 'business.nav.waitlist'),
      show: services && can('bookings.schedule'),
    },
    {
      key: 'finance',
      href: `/business/${business.id}/finance`,
      label: t(locale, 'business.nav.finance'),
      show: can('finance.view'),
    },
    {
      key: 'billing',
      href: `/business/${business.id}/billing`,
      label: t(locale, 'business.nav.billing'),
      show: can('finance.view'),
    },
    {
      key: 'ads',
      href: `/business/${business.id}/ads`,
      label: t(locale, 'business.nav.ads'),
      show: can('finance.view'),
    },
    {
      key: 'shopper',
      href: `/business/${business.id}/shopper`,
      label: t(locale, 'business.nav.shopper'),
      show: can('onboarding.manage'),
    },
    {
      key: 'promotions',
      href: `/business/${business.id}/promotions`,
      label: t(locale, 'business.nav.promotions'),
      show: can('promotions.manage'),
    },
    {
      key: 'clients',
      href: `/business/${business.id}/clients`,
      label: t(locale, 'business.nav.clients'),
      show: can('clients.view'),
    },
    {
      key: 'notifications',
      href: `/business/${business.id}/notifications`,
      label: t(locale, 'business.nav.alerts'),
      show: true,
    },
    {
      key: 'settings',
      href: `/business/${business.id}/settings`,
      label: t(locale, 'business.nav.settings'),
      show: can('settings.manage'),
    },
    {
      key: 'team',
      href: `/business/${business.id}/team`,
      label: t(locale, 'business.nav.team'),
      show: can('members.view'),
    },
    {
      key: 'verification',
      href: `/business/${business.id}/onboarding`,
      label: t(locale, 'business.nav.verification'),
      show: can('onboarding.manage'),
    },
    {
      key: 'account',
      href: `/business/${business.id}/account`,
      label: t(locale, 'business.nav.account'),
      show: true,
    },
  ];
  const visible = tabs.filter((tab) => tab.show && !hiddenTabs.includes(tab.key));
  const modeKeys: readonly string[] = MODE_TABS[mode];
  const groups: { label: string; items: typeof visible }[] = [
    {
      label: t(locale, 'business.nav.group.shared'),
      items: visible.filter(
        (tab) =>
          tab.key !== 'gateway' && !modeKeys.includes(tab.key) && !ACCOUNT_TABS.includes(tab.key),
      ),
    },
    {
      label: t(locale, `business.mode.${mode}`),
      items: visible.filter((tab) => modeKeys.includes(tab.key)),
    },
    {
      label: t(locale, 'business.nav.group.account'),
      items: visible.filter((tab) => ACCOUNT_TABS.includes(tab.key)),
    },
  ];
  return (
    <>
      <div className="sidenav-head">
        <Link href="/business/gateway" className="wordmark">
          {t(locale, 'app.name')}
        </Link>
        <small>{t(locale, 'surface.business')}</small>
      </div>
      <Link
        href="/business/gateway"
        className="workspace-card"
        aria-current={current === 'gateway' ? 'page' : undefined}
        aria-label={`${business.displayName[locale]}. ${t(locale, 'business.nav.switchWorkspace')}`}
      >
        <span>
          <strong>{business.displayName[locale]}</strong>
          <small>{t(locale, 'business.nav.gateway')}</small>
        </span>
        <span aria-hidden="true">⇅</span>
      </Link>
      {activated.length === 2 ? (
        <nav className="mode-segment" aria-label={t(locale, 'business.mode.switch')}>
          {activated.map((m) => (
            <Link
              key={m}
              href={`/business/${business.id}/mode/${m}`}
              aria-current={m === mode ? 'true' : undefined}
              prefetch={false}
            >
              {t(locale, `business.mode.${m}`)}
            </Link>
          ))}
        </nav>
      ) : null}
      <nav aria-label={t(locale, 'business.nav.label')}>
        {groups
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <div key={g.label}>
              <p className="sidenav-group">{g.label}</p>
              <ul>
                {g.items.map((tab) => (
                  <li key={tab.key}>
                    <Link
                      href={tab.href}
                      className="sidenav-link"
                      aria-current={current === tab.key ? 'page' : undefined}
                    >
                      {tab.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </nav>
      <div className="sidenav-foot">
        <form action={setLanguage}>
          <input type="hidden" name="lang" value={locale === 'ar' ? 'en' : 'ar'} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button className="linklike" type="submit">
            {/* Speech-input users say the visible word, so it stays in the name (WCAG 2.5.3). */}
            <span className="sr-only">{t(locale, 'language.label')}: </span>
            <span lang={locale === 'ar' ? 'en' : 'ar'}>{t(locale, 'language.switch')}</span>
          </button>
        </form>
        <form action={signOut}>
          <button className="linklike" type="submit">
            {t(locale, 'common.signOut')}
          </button>
        </form>
      </div>
    </>
  );
}
