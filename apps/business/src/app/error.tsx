'use client';

import { t } from '@jays/i18n';
import { useEffect } from 'react';
import { reportPageError } from './crash-actions';

/** Shown instead of a broken page (audit P1-7). The crash is reported without personal data. */
export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const locale =
    typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar' : 'en';
  useEffect(() => {
    void reportPageError(error.digest ?? null, window.location.pathname);
  }, [error]);
  return (
    <main className="page narrow" role="alert">
      <h1>{t(locale, 'crash.title')}</h1>
      <p>{t(locale, 'crash.pageBody')}</p>
      <button className="btn" type="button" onClick={() => reset()}>
        {t(locale, 'crash.retry')}
      </button>
    </main>
  );
}
