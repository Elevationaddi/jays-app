import Link from 'next/link';
import { ErrorAlert } from '../../components/ErrorAlert';
import { TopBar } from '../../components/TopBar';
import { translator } from '../../lib/i18n';
import { confirmReset, requestReset } from '../sign-in/actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * B-38 Forgot password (ADR-0043). Step 1 asks for the email or phone; step 2 takes the code and
 * a new password. With no email provider (ADR-0041) the code comes from JAYS support, who check
 * the person's identity first; the page says so instead of claiming a code was sent.
 */
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const c = params['c'] ?? '';
  const to = params['to'] ?? '';
  const assisted = params['d'] === 'assisted';
  return (
    <>
      <TopBar locale={locale} returnTo="/forgot-password" signedIn={false} />
      <main className="page narrow">
        <h1>{tr('auth.reset.title')}</h1>
        <ErrorAlert locale={locale} code={params['error']} retryAfter={params['retryAfter']} />
        {!c ? (
          <form action={requestReset}>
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
            <button className="btn block" type="submit">
              {tr('auth.reset.send')}
            </button>
          </form>
        ) : (
          <form action={confirmReset}>
            <input type="hidden" name="c" value={c} />
            <input type="hidden" name="to" value={to} />
            <input type="hidden" name="d" value={params['d'] ?? ''} />
            <p className="muted" role="status">
              {assisted
                ? tr('auth.assisted.reset')
                : tr('auth.verify.sentTo', { destination: `⁦${to}⁩` })}
            </p>
            <div className="field">
              <label htmlFor="code">{tr('auth.code')}</label>
              <input
                id="code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                dir="ltr"
                required
              />
            </div>
            <div className="field">
              <label htmlFor="newPassword">{tr('auth.newPassword')}</label>
              <input
                id="newPassword"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                minLength={10}
                required
              />
              <p className="hint">{tr('auth.password.hint')}</p>
            </div>
            <button className="btn block" type="submit">
              {tr('auth.reset.submit')}
            </button>
          </form>
        )}
        <p>
          <Link href="/sign-in">{tr('common.back')}</Link>
        </p>
      </main>
    </>
  );
}
