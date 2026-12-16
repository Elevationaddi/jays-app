import { ApiClientError } from '@jays/api-client';
import type { BusinessView } from '@jays/contracts';
import { fils, formatAed } from '@jays/domain';
import { t, type Locale } from '@jays/i18n';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { serverApi } from '../lib/api';
import { BusinessNav, type Tab } from './BusinessNav';
import { DrawerShell } from './DrawerShell';
import { ErrorAlert } from './ErrorAlert';

/** Loads the business the member is working in, or 404s (also for businesses they are not in). */
export async function loadBusiness(businessId: string): Promise<BusinessView> {
  try {
    return await (await serverApi()).business(businessId);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) notFound();
    throw error;
  }
}

/** The shared workspace frame: top bar, business name, tabs, title and flash messages. */
export function Workspace({
  locale,
  business,
  tab,
  path,
  title,
  intro,
  error,
  notice,
  subtitle,
  actions,
  back,
  children,
}: {
  locale: Locale;
  business: BusinessView;
  tab: Tab;
  path: string;
  title: string;
  /** Replaces the business name under the title (prototype: date and mode, or a count). */
  subtitle?: string | undefined;
  /** Shown at the end of the title row (prototype: primary action or date range). */
  actions?: ReactNode;
  /** A back link above the title (prototype detail pages). */
  back?: { href: string; label: string } | undefined;
  intro?: string | undefined;
  error?: string | undefined;
  notice?: string | undefined;
  children: ReactNode;
}) {
  return (
    <WorkspaceShell locale={locale} business={business} tab={tab} returnTo={path}>
      <main className="page" id="main">
        {back ? (
          <p className="back-row">
            <Link href={back.href}>
              <span aria-hidden="true" className="chev prev" /> {back.label}
            </Link>
          </p>
        ) : null}
        <div className="page-head">
          <div>
            <h1>{title}</h1>
            <p className="muted">{subtitle ?? business.displayName[locale]}</p>
            {intro ? <p className="muted page-intro">{intro}</p> : null}
          </div>
          {actions ? <div className="page-actions">{actions}</div> : null}
        </div>
        <ErrorAlert locale={locale} code={error} />
        {notice ? (
          <div className="alert info" role="status">
            {notice}
          </div>
        ) : null}
        {children}
      </main>
    </WorkspaceShell>
  );
}

/** The side nav frame alone, for pages that lay out their own heading. */
export function WorkspaceShell({
  locale,
  business,
  tab,
  returnTo,
  children,
}: {
  locale: Locale;
  business: Pick<BusinessView, 'id' | 'myCapabilities' | 'modes' | 'displayName'>;
  tab: Tab;
  returnTo: string;
  children: ReactNode;
}) {
  return (
    <DrawerShell
      tone="dark"
      menuLabel={t(locale, 'nav.menu')}
      closeLabel={t(locale, 'nav.menu.close')}
      topbar={
        <div>
          <strong>{business.displayName[locale]}</strong>
          <small style={{ display: 'block' }}>{t(locale, 'surface.business')}</small>
        </div>
      }
      nav={<BusinessNav locale={locale} business={business} current={tab} returnTo={returnTo} />}
    >
      {children}
    </DrawerShell>
  );
}

/** AED amount from integer fils for a form field (no grouping, two decimals). */
export const aedInput = (fils: number) => (fils / 100).toFixed(2);

/** Formats integer fils as AED for display in the locale. */
/** AED from fils; signed, because a balance goes negative after a chargeback. */
export const money = (amount: number, locale: Locale) =>
  amount < 0
    ? new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
        style: 'currency',
        currency: 'AED',
        minimumFractionDigits: 2,
      }).format(amount / 100)
    : formatAed(fils(amount), locale);
