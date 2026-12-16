import { ApiClientError } from '@jays/api-client';
import type { BusinessModeStatus, MyMembership } from '@jays/contracts';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { TopBar } from '../../../components/TopBar';
import { serverApi } from '../../../lib/api';
import { translator } from '../../../lib/i18n';
import { activateMode, leaveBusiness, respondToInvitation } from '../actions';

type Search = Promise<Record<string, string | undefined>>;

export default async function GatewayPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const api = await serverApi();
  let me;
  let memberships: MyMembership[];
  try {
    [me, { items: memberships }] = await Promise.all([api.me(), api.memberships({ limit: 100 })]);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401)
      redirect('/sign-in?returnTo=/business/gateway');
    return (
      <>
        <TopBar locale={locale} returnTo="/business/gateway" signedIn />
        <main className="page">
          <ErrorAlert
            locale={locale}
            code={error instanceof ApiClientError ? error.code : 'INTERNAL'}
          />
          <Link className="btn" href="/business/gateway">
            {tr('common.retry')}
          </Link>
        </main>
      </>
    );
  }
  const invitations = memberships.filter((m) => m.status === 'invited');
  const active = memberships.filter((m) => m.status === 'active');
  const name = (m: MyMembership) => m.business.displayName[locale];
  const roles = (m: MyMembership) =>
    m.permissions.map((p) => tr(`permission.${p}`)).join(locale === 'ar' ? '، ' : ', ');

  // Prototype B-04: the gateway sits outside the workspace frame, a centred column of businesses,
  // each with its two management modes, their status and the next step.
  return (
    <>
      <TopBar
        locale={locale}
        returnTo="/business/gateway"
        signedIn
        name={me.displayName ?? me.email ?? me.phone}
      />
      <main className="page gateway">
        <div>
          <h1>{tr('joie.gw.title')}</h1>
          <p className="muted">{me.displayName ?? me.email ?? me.phone}</p>
        </div>
        <ErrorAlert locale={locale} code={params['error']} />
        {params['left'] ? (
          <div className="alert info" role="status">
            {tr('business.leave.done')}
          </div>
        ) : null}
        {invitations.map((m) => (
          <section key={m.membershipId} className="gw-card warm" aria-label={tr('joie.gw.invited')}>
            <p>
              {tr('business.invitation.from', {
                business: name(m),
                permissions: roles(m),
              })}
            </p>
            <form action={respondToInvitation} className="action-row">
              <input type="hidden" name="membershipId" value={m.membershipId} />
              <button className="btn compact" name="decision" value="accept" type="submit">
                {tr('business.invitation.accept')}
              </button>
              <button
                className="btn secondary compact"
                name="decision"
                value="decline"
                type="submit"
              >
                {tr('business.invitation.decline')}
              </button>
            </form>
          </section>
        ))}
        {active.length === 0 ? (
          <section className="gw-card">
            <p className="muted">{tr('business.gateway.none')}</p>
            <Link className="btn" href="/business/new">
              {tr('business.gateway.create')}
            </Link>
          </section>
        ) : null}
        {active.map((m) => (
          <section key={m.membershipId} className="gw-card" aria-labelledby={`b-${m.business.id}`}>
            <div className="gw-head">
              <div>
                <h2 id={`b-${m.business.id}`}>{name(m)}</h2>
                <p className="muted">{roles(m)}</p>
              </div>
              <span className={`badge ${m.business.status}`}>
                {tr(`business.status.${m.business.status}`)}
              </span>
            </div>
            <div className="gw-modes">
              {(['shop', 'services'] as const).map((mode) => (
                <ModeCard key={mode} mode={mode} membership={m} tr={tr} />
              ))}
            </div>
          </section>
        ))}
        <div className="gw-foot">
          <Link href="/business/new">
            <span aria-hidden="true">+ </span>
            {tr('joie.gw.add')}
          </Link>
          {active.length ? (
            <details>
              <summary>{tr('joie.gw.leave')}</summary>
              {active.map((m) => (
                <form key={m.membershipId} action={leaveBusiness} className="gw-leave">
                  <p className="muted">
                    <strong>{tr('business.leave.title', { business: name(m) })}</strong>.{' '}
                    {tr('business.leave.body')}
                  </p>
                  <input type="hidden" name="membershipId" value={m.membershipId} />
                  <label className="row">
                    <input type="checkbox" name="confirm" value="yes" required />{' '}
                    {tr('business.leave.confirm')}
                  </label>
                  <button className="btn secondary danger compact" type="submit">
                    {tr('business.leave.submit')}
                  </button>
                </form>
              ))}
            </details>
          ) : null}
        </div>
      </main>
    </>
  );
}

function ModeCard({
  mode,
  membership,
  tr,
}: {
  mode: 'shop' | 'services';
  membership: MyMembership;
  tr: Awaited<ReturnType<typeof translator>>['tr'];
}) {
  const status: BusinessModeStatus = membership.business.modes[mode];
  const canActivate = membership.business.myCapabilities.includes('modes.manage');
  const id = membership.business.id;
  return (
    <article className={`gw-mode${status === 'not_activated' ? ' off' : ''}`}>
      <div className="gw-mode-head">
        <h3>{tr(`business.mode.${mode}`)}</h3>
        <span className={`badge ${status}`}>{tr(`business.mode.status.${status}`)}</span>
      </div>
      <p className="muted">
        {status === 'not_activated' && !canActivate
          ? tr('joie.gw.ownerOnly')
          : tr(`business.mode.${mode}.description`)}
      </p>
      {status === 'not_activated' ? (
        canActivate ? (
          <form action={activateMode}>
            <input type="hidden" name="businessId" value={id} />
            <input type="hidden" name="mode" value={mode} />
            <button className="btn secondary compact" type="submit">
              {tr('joie.gw.activate')}
            </button>
          </form>
        ) : null
      ) : status === 'active' ? (
        <Link className="btn compact" href={`/business/${id}/mode/${mode}`} prefetch={false}>
          {tr('joie.gw.open')}
        </Link>
      ) : (
        <Link className="btn secondary compact" href={`/business/${id}/onboarding`}>
          {tr('joie.gw.checklist')}
        </Link>
      )}
    </article>
  );
}
