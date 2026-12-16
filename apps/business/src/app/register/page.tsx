import Link from 'next/link';
import { ErrorAlert } from '../../components/ErrorAlert';
import { PasswordInput } from '../../components/PasswordInput';
import { TopBar } from '../../components/TopBar';
import { translator } from '../../lib/i18n';
import { register } from '../sign-in/actions';

type Search = Promise<Record<string, string | undefined>>;

export default async function RegisterPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const phone = params['channel'] === 'phone';
  return (
    <>
      <TopBar
        locale={locale}
        returnTo={phone ? '/register?channel=phone' : '/register'}
        signedIn={false}
      />
      <main className="page narrow">
        <h1>{tr('auth.register.title')}</h1>
        <p className="muted">{tr('joie.biz.registerIntro')}</p>
        <ErrorAlert locale={locale} code={params['error']} retryAfter={params['retryAfter']} />
        <form action={register}>
          <input type="hidden" name="channel" value={phone ? 'phone' : 'email'} />
          <input type="hidden" name="locale" value={locale} />
          <div className="field">
            <label htmlFor="contact">{phone ? tr('auth.phone') : tr('auth.email')}</label>
            <input
              id="contact"
              name="contact"
              type={phone ? 'tel' : 'email'}
              dir="ltr"
              autoComplete={phone ? 'tel' : 'email'}
              required
              defaultValue={params['contact'] ?? ''}
              aria-describedby={phone ? 'contact-hint' : undefined}
            />
            {phone ? (
              <span id="contact-hint" className="hint">
                {tr('auth.phone.hint')}
              </span>
            ) : null}
          </div>
          <p>
            <Link href={phone ? '/register' : '/register?channel=phone'}>
              {phone ? tr('auth.useEmail') : tr('auth.usePhone')}
            </Link>
          </p>
          <div className="field">
            <label htmlFor="password">{tr('auth.password')}</label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              minLength={10}
              describedBy="password-hint"
              show={tr('joie.auth.show')}
              hide={tr('joie.auth.hide')}
            />
            <span id="password-hint" className="hint">
              {tr('auth.password.hint')}
            </span>
          </div>
          <label className="check">
            <input type="checkbox" name="acceptTerms" required />
            <span>{tr('joie.biz.terms')}</span>
          </label>
          <fieldset className="check-group">
            <legend>{tr('auth.marketing')}</legend>
            {(['email', 'sms', 'push'] as const).map((c) => (
              <label className="check" key={c}>
                <input type="checkbox" name={`marketing.${c}`} />
                <span>{tr(`auth.marketing.${c}`)}</span>
              </label>
            ))}
          </fieldset>
          <button className="btn block" type="submit">
            {tr('common.continue')}
          </button>
        </form>
        <p className="auth-foot">
          {tr('joie.biz.registered')} <Link href="/sign-in">{tr('common.signIn')}</Link>
        </p>
      </main>
    </>
  );
}
