import { BRAND } from '@jays/i18n';
import { Workspace, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { changeMyPassword, signOutDevice } from '../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * B-41 My account and security (ADR-0043): any team member can change their own password, which
 * signs out their other devices, and see or sign out the devices where they are signed in. Team
 * alert choices for the whole business stay under Settings.
 */
export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Search;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const path = `/business/${businessId}/account`;
  const sessions = await (await serverApi()).mySessions();
  const when = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Dubai',
  });
  const notice = query['changed']
    ? tr('account.passwordChanged', { n: Number(query['changed']) || 0 })
    : query['signedOut']
      ? tr('account.deviceSignedOut')
      : undefined;
  return (
    <Workspace
      locale={locale}
      business={business}
      tab="account"
      path={path}
      title={tr('account.title')}
      intro={tr('account.intro')}
      error={query['error']}
      notice={notice}
    >
      <section className="card" aria-labelledby="password">
        <h2 id="password">{tr('account.password')}</h2>
        <form action={changeMyPassword}>
          <input type="hidden" name="businessId" value={businessId} />
          <div className="field">
            <label htmlFor="currentPassword">{tr('account.currentPassword')}</label>
            <input
              id="currentPassword"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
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
            <span className="hint">{tr('account.passwordHint')}</span>
          </div>
          <button className="btn" type="submit">
            {tr('account.changePassword')}
          </button>
        </form>
      </section>
      <section className="card" aria-labelledby="devices">
        <h2 id="devices">{tr('account.devices')}</h2>
        <p className="muted">{tr('account.devicesHint')}</p>
        <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
          {sessions.items.map((s) => (
            <li key={s.id} className="meta">
              <span dir="ltr">{describeDevice(s.userAgent) ?? tr('account.unknownDevice')}</span>
              {s.current ? <span className="badge active">{tr('account.thisDevice')}</span> : null}
              <span className="muted">
                {tr('account.lastUsed', { when: when.format(new Date(s.lastUsedAt)) })}
              </span>
              {!s.current ? (
                <form action={signOutDevice} style={{ display: 'inline' }}>
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="sessionId" value={s.id} />
                  <button className="btn secondary" type="submit">
                    {tr('account.signOutDevice')}
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </Workspace>
  );
}

/** A short, readable device name from a user agent, without showing the raw string. */
function describeDevice(ua: string | null): string | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : /okhttp|Expo|ReactNative/i.test(ua)
            ? `${BRAND.name.en} app`
            : null;
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  return [browser, os].filter(Boolean).join(' · ') || null;
}
