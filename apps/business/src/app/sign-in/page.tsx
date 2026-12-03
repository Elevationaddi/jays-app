import Link from 'next/link';
import { ErrorAlert } from '../../components/ErrorAlert';
import { TopBar } from '../../components/TopBar';
import { safeReturnTo } from '../../lib/api';
import { translator } from '../../lib/i18n';
import { signIn } from './actions';

type Search = Promise<Record<string, string | undefined>>;

export default async function SignInPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const returnTo = safeReturnTo(params['returnTo'], '/business/gateway');
  return (
    <>
      <TopBar locale={locale} returnTo="/sign-in" signedIn={false} />
      <main className="page narrow">
        <h1>{tr('auth.signIn.title')}</h1>
        <p className="muted">{tr('surface.business')}</p>
        <ErrorAlert locale={locale} code={params['error']} retryAfter={params['retryAfter']} />
        <form action={signIn}>
          <input type="hidden" name="returnTo" value={returnTo} />
          <div className="field">
            <label htmlFor="identifier">{tr('auth.identifier')}</label>
            <input
              id="identifier"
              name="identifier"
              type="text"
              dir="ltr"
              autoComplete="username"
              required
              defaultValue={params['identifier'] ?? ''}
            />
          </div>
          <div className="field">
            <label htmlFor="password">{tr('auth.password')}</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>
          {params['error'] === 'TWO_FACTOR_REQUIRED' ||
          params['error'] === 'INVALID_TWO_FACTOR_CODE' ? (
            <div className="field">
              <label htmlFor="totpCode">{tr('auth.twoFactor.code')}</label>
              <input
                id="totpCode"
                name="totpCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                dir="ltr"
                required
              />
            </div>
          ) : null}
          <button className="btn block" type="submit">
            {tr('common.signIn')}
          </button>
        </form>
        <p>
          <Link href="/forgot-password">{tr('auth.forgot')}</Link>
        </p>
        <p>
          <Link href="/register">{tr('auth.noAccount')}</Link>
        </p>
      </main>
    </>
  );
}
