import { t, textDirection } from '@jays/i18n';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DemoSwitcher } from '../components/DemoSwitcher';
import { isStaging } from '../lib/api';
import { currentLocale } from '../lib/i18n';
import { fontVariables } from './fonts';
import './tokens.css';
import './globals.css';
import '@jays/ui/portal.css';
import { ScrollRegions } from '../components/ScrollRegions';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  return {
    robots: { index: false, follow: false },
    title: `${t(locale, 'surface.business')} · ${t(locale, 'app.name')}`,
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await currentLocale();
  return (
    <html lang={locale} dir={textDirection(locale)} className={fontVariables}>
      <body>
        {isStaging() ? (
          <aside className="staging-notice" aria-label={t(locale, 'staging.noticeLabel')}>
            {t(locale, 'staging.notice')}
          </aside>
        ) : null}
        {children}
        <ScrollRegions />
        <DemoSwitcher />
      </body>
    </html>
  );
}
