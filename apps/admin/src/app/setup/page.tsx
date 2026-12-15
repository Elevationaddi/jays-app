import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ErrorAlert } from '../../components/ErrorAlert';
import { TopBar } from '../../components/TopBar';
import { adminSetupApi, adminSetupConfigured } from '../../lib/admin-setup';
import { translator } from '../../lib/i18n';
import { createFirstAdmin } from './actions';

type Search = Promise<Record<string, string | undefined>>;

export const dynamic = 'force-dynamic';

/**
 * First-time set-up of a new platform: creates the first superadmin as an invitation, without a
 * terminal. Shown only when this console has ADMIN_SETUP_SECRET and the platform has no
 * superadmin yet; otherwise it is a 404 or points to sign in.
 */
export default async function SetupPage({ searchParams }: { searchParams: Search }) {
  if (!adminSetupConfigured()) notFound();
  const params = await searchParams;
  const { locale, tr } = await translator();
  let needed: boolean | null;
  try {
    const { status, json } = await adminSetupApi('GET');
    if (status === 404) notFound();
    needed = status === 200 ? json?.['needed'] === true : null;
  } catch (error) {
    if ((error as { digest?: string }).digest?.startsWith('NEXT_')) throw error;
    needed = null;
  }
  return (
    <>
      <TopBar locale={locale} returnTo="/setup" signedIn={false} />
      <main className="page narrow">
        <h1>{tr('admin.setup.title')}</h1>
        {params['error'] === 'ALREADY_SET_UP' || needed === false ? (
          <div className="alert info" role="status">
            {tr('admin.setup.done')} <Link href="/sign-in">{tr('common.signIn')}</Link>
          </div>
        ) : needed === null ? (
          <ErrorAlert locale={locale} code="OFFLINE" />
        ) : (
          <>
            <p className="muted">{tr('admin.setup.intro')}</p>
            <ErrorAlert locale={locale} code={params['error']} />
            <form action={createFirstAdmin}>
              <div className="field">
                <label htmlFor="email">{tr('admin.setup.email')}</label>
                <input id="email" name="email" type="email" autoComplete="email" required />
              </div>
              <div className="field">
                <label htmlFor="displayName">{tr('admin.setup.name')}</label>
                <input
                  id="displayName"
                  name="displayName"
                  autoComplete="name"
                  minLength={2}
                  maxLength={100}
                  required
                />
              </div>
              <button className="btn block" type="submit">
                {tr('admin.setup.submit')}
              </button>
            </form>
          </>
        )}
      </main>
    </>
  );
}
